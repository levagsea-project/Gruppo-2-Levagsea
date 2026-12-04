package quorma.backend.admin;

import java.sql.Types;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** The append-only trail of what admins did to accounts (the {@code admin_actions} table), the admins they created included. */
@Service
public class AdminAuditService {

    static final String CREDIT_ADJUSTMENT = "CREDIT_ADJUSTMENT";
    static final String ACCOUNT_DISABLED = "ACCOUNT_DISABLED";
    static final String ACCOUNT_ENABLED = "ACCOUNT_ENABLED";
    static final String ADMIN_CREATED = "ADMIN_CREATED";
    static final String ADMIN_PASSWORD_RESET = "ADMIN_PASSWORD_RESET";

    private final JdbcClient jdbc;

    public AdminAuditService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Writes one row with the given id (the ledger row of an adjustment points to it) and returns the id. */
    UUID record(UUID id, UUID adminId, String action, UUID targetUserId, Long amount, String reason) {
        jdbc.sql("insert into admin_actions (id, admin_id, action, target_user_id, amount, reason)"
                        + " values (:id, :admin, :action, :target, :amount, :reason)")
                .param("id", id).param("admin", adminId).param("action", action)
                .param("target", targetUserId).param("amount", amount, Types.BIGINT)
                .param("reason", reason).update();
        return id;
    }

    public AdminPage<AdminActionResponse> list(UUID targetUserId, int page, int size) {
        int p = AdminPage.clampPage(page);
        int s = AdminPage.clampSize(size);
        String where = targetUserId == null ? "" : " where a.target_user_id = :target";
        var count = jdbc.sql("select count(*) from admin_actions a" + where);
        var rows = jdbc.sql("select a.id, a.action, a.admin_id, adm.username as admin_username, a.target_user_id,"
                + " t.username as target_username, a.amount, a.reason, a.created_at"
                + " from admin_actions a join users adm on adm.id = a.admin_id join users t on t.id = a.target_user_id"
                + where + " order by a.created_at desc, a.id limit :size offset :offset");
        if (targetUserId != null) {
            count = count.param("target", targetUserId);
            rows = rows.param("target", targetUserId);
        }
        long total = count.query(Long.class).single();
        List<AdminActionResponse> items = rows.param("size", s).param("offset", (long) p * s)
                .query((rs, n) -> new AdminActionResponse(Sql.uuid(rs, "id"), rs.getString("action"),
                        Sql.uuid(rs, "admin_id"), rs.getString("admin_username"), Sql.uuid(rs, "target_user_id"),
                        rs.getString("target_username"), (Long) rs.getObject("amount"), rs.getString("reason"),
                        Sql.instant(rs, "created_at")))
                .list();
        return new AdminPage<>(items, p, s, total);
    }
}
