package quorma.backend.site;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import quorma.backend.catalogue.PreferredLocales;
import quorma.backend.common.ErrorCodes;

/**
 * News posts: a date and one text per language, Italian required and the fallback of every language (like card texts).
 * The public side shows the posts whose date has come; the backoffice sees and edits all of them.
 */
@Service
public class NewsService {

    static final int MAX_PUBLIC_SIZE = 50;
    static final int MAX_ADMIN_SIZE = 100;
    private static final Pattern LOCALE = Pattern.compile("^[a-z]{2}(-[A-Z]{2})?$");
    private static final String ITALIAN = "it";

    private final JdbcClient jdbc;

    public NewsService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    private record Post(UUID id, Instant publishedAt) {
    }

    // ---- public ----------------------------------------------------------------------------------------------------

    /** Published posts, newest first, each in the first language of {@code locales} that it has. No body: that is the detail. */
    @Transactional(readOnly = true)
    public SitePage<NewsItem> list(PreferredLocales locales, int page, int size) {
        int p = SitePage.clampPage(page);
        int s = SitePage.clampSize(size, MAX_PUBLIC_SIZE);
        long total = jdbc.sql("select count(*) from news_posts where published_at <= now()").query(Long.class).single();
        List<Post> posts = jdbc.sql("select id, published_at from news_posts where published_at <= now()"
                        + " order by published_at desc, id limit :size offset :offset")
                .param("size", s).param("offset", (long) p * s)
                .query((rs, n) -> post(rs)).list();
        Map<UUID, Map<String, NewsText>> texts = textsOf(posts.stream().map(Post::id).toList());
        List<NewsItem> items = new ArrayList<>();
        for (Post post : posts) {
            items.add(pick(post, texts.get(post.id()), locales, false));
        }
        return new SitePage<>(items, p, s, total);
    }

    /** One published post with its body. */
    @Transactional(readOnly = true)
    public NewsItem get(UUID id, PreferredLocales locales) {
        Post post = jdbc.sql("select id, published_at from news_posts where id = :id and published_at <= now()")
                .param("id", id).query((rs, n) -> post(rs)).optional()
                .orElseThrow(() -> new SiteException(HttpStatus.NOT_FOUND, ErrorCodes.NEWS_NOT_FOUND));
        return pick(post, textsOf(List.of(id)).get(id), locales, true);
    }

    // ---- backoffice ------------------------------------------------------------------------------------------------

    @Transactional(readOnly = true)
    public SitePage<AdminNews> adminList(int page, int size) {
        int p = SitePage.clampPage(page);
        int s = SitePage.clampSize(size, MAX_ADMIN_SIZE);
        long total = jdbc.sql("select count(*) from news_posts").query(Long.class).single();
        List<AdminNews> rows = jdbc.sql("select id, published_at, created_at, updated_at, published_at <= now() as published"
                        + " from news_posts order by published_at desc, id limit :size offset :offset")
                .param("size", s).param("offset", (long) p * s)
                .query((rs, n) -> new AdminNews(rs.getObject("id", UUID.class), instant(rs, "published_at"),
                        rs.getBoolean("published"), instant(rs, "created_at"), instant(rs, "updated_at"), null))
                .list();
        Map<UUID, Map<String, NewsText>> texts = textsOf(rows.stream().map(AdminNews::id).toList());
        List<AdminNews> items = rows.stream().map(r -> new AdminNews(r.id(), r.publishedAt(), r.published(),
                r.createdAt(), r.updatedAt(), texts.getOrDefault(r.id(), Map.of()))).toList();
        return new SitePage<>(items, p, s, total);
    }

    @Transactional(readOnly = true)
    public AdminNews adminGet(UUID id) {
        AdminNews row = jdbc.sql("select id, published_at, created_at, updated_at, published_at <= now() as published"
                        + " from news_posts where id = :id")
                .param("id", id)
                .query((rs, n) -> new AdminNews(rs.getObject("id", UUID.class), instant(rs, "published_at"),
                        rs.getBoolean("published"), instant(rs, "created_at"), instant(rs, "updated_at"), null))
                .optional()
                .orElseThrow(() -> new SiteException(HttpStatus.NOT_FOUND, ErrorCodes.NEWS_NOT_FOUND));
        return new AdminNews(row.id(), row.publishedAt(), row.published(), row.createdAt(), row.updatedAt(),
                textsOf(List.of(id)).getOrDefault(id, Map.of()));
    }

    @Transactional
    public AdminNews create(UUID adminId, NewsRequest request) {
        checkTexts(request.texts());
        UUID id = jdbc.sql("insert into news_posts (published_at, created_by) values (coalesce(:published, now()), :admin) returning id")
                .param("published", offset(request.publishedAt()), Types.TIMESTAMP_WITH_TIMEZONE)
                .param("admin", adminId).query(UUID.class).single();
        insertTexts(id, request.texts());
        return adminGet(id);
    }

    /** Replaces the texts (a language left out is removed); {@code publishedAt} left out keeps the date. */
    @Transactional
    public AdminNews replace(UUID id, NewsRequest request) {
        checkTexts(request.texts());
        int changed = jdbc.sql("update news_posts set published_at = coalesce(:published, published_at), updated_at = now() where id = :id")
                .param("published", offset(request.publishedAt()), Types.TIMESTAMP_WITH_TIMEZONE)
                .param("id", id).update();
        if (changed == 0) {
            throw new SiteException(HttpStatus.NOT_FOUND, ErrorCodes.NEWS_NOT_FOUND);
        }
        jdbc.sql("delete from news_texts where news_id = :id").param("id", id).update();
        insertTexts(id, request.texts());
        return adminGet(id);
    }

    @Transactional
    public void delete(UUID id) {
        if (jdbc.sql("delete from news_posts where id = :id").param("id", id).update() == 0) {
            throw new SiteException(HttpStatus.NOT_FOUND, ErrorCodes.NEWS_NOT_FOUND);
        }
    }

    // ---- helpers ---------------------------------------------------------------------------------------------------

    private static void checkTexts(Map<String, NewsText> texts) {
        for (String locale : texts.keySet()) {
            if (!LOCALE.matcher(locale).matches()) {
                throw new SiteException(HttpStatus.BAD_REQUEST, ErrorCodes.NEWS_LOCALE_INVALID);
            }
        }
        if (!texts.containsKey(ITALIAN)) {
            throw new SiteException(HttpStatus.BAD_REQUEST, ErrorCodes.NEWS_ITALIAN_REQUIRED);
        }
    }

    private void insertTexts(UUID id, Map<String, NewsText> texts) {
        texts.forEach((locale, t) -> jdbc.sql("insert into news_texts (news_id, locale, title, summary, body)"
                        + " values (:id, :locale, :title, :summary, :body)")
                .param("id", id).param("locale", locale).param("title", t.title().strip())
                .param("summary", blankToNull(t.summary()), Types.VARCHAR)
                .param("body", blankToNull(t.body()), Types.VARCHAR).update());
    }

    private Map<UUID, Map<String, NewsText>> textsOf(List<UUID> ids) {
        Map<UUID, Map<String, NewsText>> out = new LinkedHashMap<>();
        if (ids.isEmpty()) {
            return out;
        }
        jdbc.sql("select news_id, locale, title, summary, body from news_texts where news_id in (:ids) order by locale")
                .param("ids", ids)
                .query((rs, n) -> {
                    out.computeIfAbsent(rs.getObject("news_id", UUID.class), k -> new LinkedHashMap<>())
                            .put(rs.getString("locale"), new NewsText(rs.getString("title"), rs.getString("summary"), rs.getString("body")));
                    return null;
                }).list();
        return out;
    }

    private static NewsItem pick(Post post, Map<String, NewsText> texts, PreferredLocales locales, boolean withBody) {
        for (String tag : locales.candidates()) {
            NewsText t = texts == null ? null : texts.get(tag);
            if (t != null) {
                return new NewsItem(post.id(), post.publishedAt(), t.title(), t.summary(), withBody ? t.body() : null, tag);
            }
        }
        throw new IllegalStateException("news post " + post.id() + " has no Italian text");
    }

    private static Post post(ResultSet rs) throws SQLException {
        return new Post(rs.getObject("id", UUID.class), instant(rs, "published_at"));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp t = rs.getTimestamp(column);
        return t == null ? null : t.toInstant();
    }

    private static OffsetDateTime offset(Instant instant) {
        return instant == null ? null : OffsetDateTime.ofInstant(instant, ZoneOffset.UTC);
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}
