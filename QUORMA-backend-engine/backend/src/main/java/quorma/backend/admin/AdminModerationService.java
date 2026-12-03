package quorma.backend.admin;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import quorma.backend.common.ErrorCodes;
import quorma.backend.match.SeriesKind;
import quorma.backend.match.SeriesStatus;
import quorma.backend.trade.TradeStatus;

/** Read-only views of trades and series, for support: who traded or played what, whoever the players are. */
@Service
@Transactional(readOnly = true)
public class AdminModerationService {

    private static final String TRADE_SELECT = "select t.id, t.status, t.proposer_id, p.username as proposer,"
            + " t.recipient_id, r.username as recipient,"
            + " (select count(*) from trade_items i where i.trade_id = t.id and i.side = 'OFFER') as offered,"
            + " (select count(*) from trade_items i where i.trade_id = t.id and i.side = 'REQUEST') as requested,"
            + " t.created_at, t.resolved_at"
            + " from trades t join users p on p.id = t.proposer_id join users r on r.id = t.recipient_id";

    private static final String TRADE_COUNT = "select count(*)"
            + " from trades t join users p on p.id = t.proposer_id join users r on r.id = t.recipient_id";

    private static final String SERIES_SELECT = "select s.id, s.kind, s.status, s.outcome, s.player_a_id,"
            + " a.username as player_a, s.player_b_id, b.username as player_b,"
            + " (select count(*) from matches m where m.series_id = s.id) as games, s.created_at, s.finished_at"
            + " from match_series s join users a on a.id = s.player_a_id join users b on b.id = s.player_b_id";

    private static final String SERIES_COUNT = "select count(*)"
            + " from match_series s join users a on a.id = s.player_a_id join users b on b.id = s.player_b_id";

    private final JdbcClient jdbc;

    public AdminModerationService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public AdminPage<AdminTradeSummary> trades(TradeStatus status, String username, int page, int size) {
        int p = AdminPage.clampPage(page);
        int s = AdminPage.clampSize(size);
        StringBuilder where = new StringBuilder(" where true");
        Map<String, Object> params = new HashMap<>();
        if (status != null) {
            where.append(" and t.status = :status");
            params.put("status", status.name());
        }
        if (username != null && !username.isBlank()) {
            where.append(" and (lower(p.username) like :like escape '\\' or lower(r.username) like :like escape '\\')");
            params.put("like", Sql.likeContains(username));
        }
        long total = jdbc.sql(TRADE_COUNT + where).params(params).query(Long.class).single();
        List<AdminTradeSummary> items = jdbc.sql(TRADE_SELECT + where
                        + " order by t.created_at desc, t.id limit :size offset :offset")
                .params(params).param("size", s).param("offset", (long) p * s)
                .query((rs, n) -> trade(rs)).list();
        return new AdminPage<>(items, p, s, total);
    }

    public AdminTradeDetail trade(UUID id) {
        AdminTradeSummary summary = jdbc.sql(TRADE_SELECT + " where t.id = :id").param("id", id)
                .query((rs, n) -> trade(rs)).optional()
                .orElseThrow(() -> new AdminException(HttpStatus.NOT_FOUND, ErrorCodes.TRADE_NOT_FOUND));
        List<AdminTradeDetail.Item> items = jdbc.sql("select i.card_instance_id, i.side, c.card_code, ci.owner_id,"
                        + " o.username as owner from trade_items i"
                        + " join card_instances ci on ci.id = i.card_instance_id"
                        + " join cards c on c.id = ci.card_id join users o on o.id = ci.owner_id"
                        + " where i.trade_id = :id order by i.side, c.card_code, i.card_instance_id")
                .param("id", id)
                .query((rs, n) -> new AdminTradeDetail.Item(Sql.uuid(rs, "card_instance_id"), rs.getString("side"),
                        rs.getString("card_code"), Sql.uuid(rs, "owner_id"), rs.getString("owner")))
                .list();
        return new AdminTradeDetail(summary, items);
    }

    public AdminPage<AdminSeriesSummary> series(SeriesStatus status, SeriesKind kind, String username, int page,
                                                int size) {
        int p = AdminPage.clampPage(page);
        int s = AdminPage.clampSize(size);
        StringBuilder where = new StringBuilder(" where true");
        Map<String, Object> params = new HashMap<>();
        if (status != null) {
            where.append(" and s.status = :status");
            params.put("status", status.name());
        }
        if (kind != null) {
            where.append(" and s.kind = :kind");
            params.put("kind", kind.name());
        }
        if (username != null && !username.isBlank()) {
            where.append(" and (lower(a.username) like :like escape '\\' or lower(b.username) like :like escape '\\')");
            params.put("like", Sql.likeContains(username));
        }
        long total = jdbc.sql(SERIES_COUNT + where).params(params).query(Long.class).single();
        List<AdminSeriesSummary> items = jdbc.sql(SERIES_SELECT + where
                        + " order by s.created_at desc, s.id limit :size offset :offset")
                .params(params).param("size", s).param("offset", (long) p * s)
                .query((rs, n) -> new AdminSeriesSummary(Sql.uuid(rs, "id"), rs.getString("kind"),
                        rs.getString("status"), rs.getString("outcome"), Sql.uuid(rs, "player_a_id"),
                        rs.getString("player_a"), Sql.uuid(rs, "player_b_id"), rs.getString("player_b"),
                        rs.getLong("games"), Sql.instant(rs, "created_at"), Sql.instant(rs, "finished_at")))
                .list();
        return new AdminPage<>(items, p, s, total);
    }

    private static AdminTradeSummary trade(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new AdminTradeSummary(Sql.uuid(rs, "id"), rs.getString("status"), Sql.uuid(rs, "proposer_id"),
                rs.getString("proposer"), Sql.uuid(rs, "recipient_id"), rs.getString("recipient"),
                rs.getLong("offered"), rs.getLong("requested"), Sql.instant(rs, "created_at"),
                Sql.instant(rs, "resolved_at"));
    }
}
