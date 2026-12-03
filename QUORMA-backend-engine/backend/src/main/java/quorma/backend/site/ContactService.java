package quorma.backend.site;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.sql.Types;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import quorma.backend.common.ErrorCodes;

/**
 * The contact form. There is no mail service: a message is stored and an admin reads it in the backoffice. The form is
 * public, so it is limited: one address may send {@code contact.max-per-email-per-hour} messages an hour and the whole site
 * {@code contact.max-per-hour} (429 {@code contact.rate_limited}). Two requests at the same instant may both pass the
 * check: the limit is a brake on spam, not an exact count.
 */
@Service
public class ContactService {

    static final int MAX_ADMIN_SIZE = 100;

    private final JdbcClient jdbc;
    private final int maxPerEmailPerHour;
    private final int maxPerHour;

    public ContactService(JdbcClient jdbc,
                          @Value("${contact.max-per-email-per-hour:3}") int maxPerEmailPerHour,
                          @Value("${contact.max-per-hour:100}") int maxPerHour) {
        this.jdbc = jdbc;
        this.maxPerEmailPerHour = maxPerEmailPerHour;
        this.maxPerHour = maxPerHour;
    }

    @Transactional
    public ContactReceipt submit(ContactRequest request) {
        String email = request.email().strip();
        long fromEmail = jdbc.sql("select count(*) from contact_messages where lower(email) = lower(:email)"
                        + " and created_at > now() - interval '1 hour'")
                .param("email", email).query(Long.class).single();
        long fromAll = jdbc.sql("select count(*) from contact_messages where created_at > now() - interval '1 hour'")
                .query(Long.class).single();
        if (fromEmail >= maxPerEmailPerHour || fromAll >= maxPerHour) {
            throw new SiteException(HttpStatus.TOO_MANY_REQUESTS, ErrorCodes.CONTACT_RATE_LIMITED);
        }
        String subject = request.subject() == null || request.subject().isBlank() ? null : request.subject().strip();
        UUID id = jdbc.sql("insert into contact_messages (topic, email, subject, message)"
                        + " values (:topic, :email, :subject, :message) returning id")
                .param("topic", request.topic()).param("email", email).param("subject", subject, Types.VARCHAR)
                .param("message", request.message().strip()).query(UUID.class).single();
        return new ContactReceipt(id);
    }

    private static final String SELECT = "select m.id, m.topic, m.email, m.subject, m.message, m.status, m.created_at,"
            + " h.username as handled_by, m.handled_at from contact_messages m left join users h on h.id = m.handled_by";

    @Transactional(readOnly = true)
    public SitePage<AdminContactMessage> list(String status, int page, int size) {
        int p = SitePage.clampPage(page);
        int s = SitePage.clampSize(size, MAX_ADMIN_SIZE);
        String where = status == null ? "" : " where m.status = :status";
        var count = jdbc.sql("select count(*) from contact_messages m" + where);
        var rows = jdbc.sql(SELECT + where + " order by m.created_at desc, m.id limit :size offset :offset");
        if (status != null) {
            count = count.param("status", status);
            rows = rows.param("status", status);
        }
        long total = count.query(Long.class).single();
        List<AdminContactMessage> items = rows.param("size", s).param("offset", (long) p * s)
                .query((rs, n) -> message(rs)).list();
        return new SitePage<>(items, p, s, total);
    }

    @Transactional(readOnly = true)
    public AdminContactMessage get(UUID id) {
        return jdbc.sql(SELECT + " where m.id = :id").param("id", id).query((rs, n) -> message(rs)).optional()
                .orElseThrow(() -> new SiteException(HttpStatus.NOT_FOUND, ErrorCodes.CONTACT_NOT_FOUND));
    }

    /** Marks a message handled (by this admin, now) or new again. The same status again changes nothing. */
    @Transactional
    public AdminContactMessage setStatus(UUID adminId, UUID id, String status) {
        int changed;
        if ("HANDLED".equals(status)) {
            changed = jdbc.sql("update contact_messages set status = 'HANDLED', handled_by = coalesce(handled_by, :admin),"
                            + " handled_at = coalesce(handled_at, now()) where id = :id")
                    .param("admin", adminId).param("id", id).update();
        } else {
            changed = jdbc.sql("update contact_messages set status = 'NEW', handled_by = null, handled_at = null where id = :id")
                    .param("id", id).update();
        }
        if (changed == 0) {
            throw new SiteException(HttpStatus.NOT_FOUND, ErrorCodes.CONTACT_NOT_FOUND);
        }
        return get(id);
    }

    @Transactional
    public void delete(UUID id) {
        if (jdbc.sql("delete from contact_messages where id = :id").param("id", id).update() == 0) {
            throw new SiteException(HttpStatus.NOT_FOUND, ErrorCodes.CONTACT_NOT_FOUND);
        }
    }

    /**
     * Deletes the messages past their retention: handled ones {@code handledDays} after they were handled, new ones
     * {@code newDays} after they arrived (0 keeps that kind forever). Returns how many were deleted.
     */
    @Transactional
    public int purge(int handledDays, int newDays) {
        return jdbc.sql("delete from contact_messages where"
                        + " (:handled > 0 and status = 'HANDLED' and handled_at < now() - make_interval(days => :handled))"
                        + " or (:new > 0 and status = 'NEW' and created_at < now() - make_interval(days => :new))")
                .param("handled", handledDays).param("new", newDays).update();
    }

    private static AdminContactMessage message(ResultSet rs) throws SQLException {
        return new AdminContactMessage(rs.getObject("id", UUID.class), rs.getString("topic"), rs.getString("email"),
                rs.getString("subject"), rs.getString("message"), rs.getString("status"), instant(rs, "created_at"),
                rs.getString("handled_by"), instant(rs, "handled_at"));
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp t = rs.getTimestamp(column);
        return t == null ? null : t.toInstant();
    }
}
