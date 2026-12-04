package quorma.backend.admin;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import quorma.backend.common.ErrorCodes;
import quorma.backend.user.CreditTransaction;
import quorma.backend.user.CreditTransactionRepository;
import quorma.backend.user.CreditTransactionType;
import quorma.backend.user.Role;
import quorma.backend.user.User;
import quorma.backend.user.UserRepository;

/** Looking at accounts, closing and reopening them, and moving credits by hand. Every change leaves an audit row. */
@Service
public class AdminUserService {

    /** The reference a ledger row of an adjustment carries: the id of the audit row. */
    static final String ADMIN_ACTION = "ADMIN_ACTION";

    private final JdbcClient jdbc;
    private final UserRepository users;
    private final CreditTransactionRepository ledger;
    private final AdminAuditService audit;

    public AdminUserService(JdbcClient jdbc, UserRepository users, CreditTransactionRepository ledger,
                            AdminAuditService audit) {
        this.jdbc = jdbc;
        this.users = users;
        this.ledger = ledger;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public AdminPage<AdminUserSummary> list(String q, Role role, Boolean disabled, int page, int size) {
        int p = AdminPage.clampPage(page);
        int s = AdminPage.clampSize(size);
        StringBuilder where = new StringBuilder(" where true");
        Map<String, Object> params = new HashMap<>();
        if (q != null && !q.isBlank()) {
            where.append(" and (lower(username) like :like escape '\\' or lower(email) like :like escape '\\'"
                    + " or lower(display_name) like :like escape '\\')");
            params.put("like", Sql.likeContains(q));
        }
        if (role != null) {
            where.append(" and role = :role");
            params.put("role", role.name());
        }
        if (disabled != null) {
            where.append(disabled ? " and disabled_at is not null" : " and disabled_at is null");
        }
        long total = jdbc.sql("select count(*) from users" + where).params(params).query(Long.class).single();
        List<AdminUserSummary> items = jdbc.sql("select id, username, display_name, email, role, credits, created_at,"
                        + " last_login_at, disabled_at from users" + where
                        + " order by created_at desc, id limit :size offset :offset")
                .params(params).param("size", s).param("offset", (long) p * s)
                .query((rs, n) -> new AdminUserSummary(Sql.uuid(rs, "id"), rs.getString("username"),
                        rs.getString("display_name"), rs.getString("email"), rs.getString("role"),
                        rs.getLong("credits"), Sql.instant(rs, "created_at"), Sql.instant(rs, "last_login_at"),
                        Sql.instant(rs, "disabled_at")))
                .list();
        return new AdminPage<>(items, p, s, total);
    }

    @Transactional(readOnly = true)
    public AdminUserDetail get(UUID id) {
        return jdbc.sql("select u.id, u.username, u.display_name, u.email, u.role, u.credits, u.created_at,"
                        + " u.last_login_at, u.disabled_at,"
                        + " (select count(*) from card_instances where owner_id = u.id) as cards,"
                        + " (select count(*) from decks where owner_id = u.id) as decks,"
                        + " (select count(*) from pack_purchases where user_id = u.id) as packs,"
                        + " (select count(*) from match_series where player_a_id = u.id or player_b_id = u.id) as series,"
                        + " (select count(*) from trades where proposer_id = u.id) as proposed,"
                        + " (select count(*) from trades where recipient_id = u.id) as received"
                        + " from users u where u.id = :id")
                .param("id", id)
                .query((rs, n) -> new AdminUserDetail(Sql.uuid(rs, "id"), rs.getString("username"),
                        rs.getString("display_name"), rs.getString("email"), rs.getString("role"),
                        rs.getLong("credits"), Sql.instant(rs, "created_at"), Sql.instant(rs, "last_login_at"),
                        Sql.instant(rs, "disabled_at"), rs.getLong("cards"), rs.getLong("decks"),
                        rs.getLong("packs"), rs.getLong("series"), rs.getLong("proposed"), rs.getLong("received")))
                .optional()
                .orElseThrow(notFound());
    }

    @Transactional(readOnly = true)
    public AdminPage<LedgerEntryResponse> ledger(UUID userId, int page, int size) {
        if (!users.existsById(userId)) {
            throw notFound().get();
        }
        int p = AdminPage.clampPage(page);
        int s = AdminPage.clampSize(size);
        long total = jdbc.sql("select count(*) from credit_transactions where user_id = :id")
                .param("id", userId).query(Long.class).single();
        List<LedgerEntryResponse> items = jdbc.sql("select id, amount, balance_after, type, reference_type, reference_id,"
                        + " created_at from credit_transactions where user_id = :id"
                        + " order by created_at desc, id limit :size offset :offset")
                .param("id", userId).param("size", s).param("offset", (long) p * s)
                .query((rs, n) -> new LedgerEntryResponse(Sql.uuid(rs, "id"), rs.getLong("amount"),
                        rs.getLong("balance_after"), rs.getString("type"), rs.getString("reference_type"),
                        Sql.uuid(rs, "reference_id"), Sql.instant(rs, "created_at")))
                .list();
        return new AdminPage<>(items, p, s, total);
    }

    /** Closes or reopens a player's account. Asking for the state it already has changes nothing and writes no audit row. */
    @Transactional
    public AdminUserDetail setDisabled(UUID adminId, UUID userId, boolean disabled, String reason) {
        User user = users.findById(userId).orElseThrow(notFound());
        requirePlayer(user);
        boolean isDisabled = user.getDisabledAt() != null;
        if (disabled != isDisabled) {
            if (disabled) {
                users.disable(userId);
            } else {
                users.enable(userId);
            }
            audit.record(UUID.randomUUID(), adminId,
                    disabled ? AdminAuditService.ACCOUNT_DISABLED : AdminAuditService.ACCOUNT_ENABLED,
                    userId, null, reason.trim());
        }
        return get(userId);
    }

    /**
     * Adds or takes away credits: one audit row, one ledger row (type ADJUSTMENT, pointing to the audit row) and the new
     * balance, under the same row lock a pack purchase takes. The balance never goes below zero.
     */
    @Transactional
    public AdminUserDetail adjustCredits(UUID adminId, UUID userId, long amount, String reason) {
        if (amount == 0) {
            throw new AdminException(HttpStatus.BAD_REQUEST, ErrorCodes.ADMIN_AMOUNT_ZERO);
        }
        User user = users.findByIdForUpdate(userId).orElseThrow(notFound());
        requirePlayer(user);
        long balance = user.getCredits() + amount;
        if (balance < 0) {
            throw new AdminException(HttpStatus.CONFLICT, ErrorCodes.ADMIN_BALANCE_NEGATIVE);
        }
        user.setCredits(balance);
        users.saveAndFlush(user);
        UUID action = audit.record(UUID.randomUUID(), adminId, AdminAuditService.CREDIT_ADJUSTMENT, userId, amount,
                reason.trim());
        ledger.save(new CreditTransaction(userId, amount, balance, CreditTransactionType.ADJUSTMENT, ADMIN_ACTION, action));
        return get(userId);
    }

    private static void requirePlayer(User user) {
        if (user.getRole() != Role.PLAYER) {
            throw new AdminException(HttpStatus.CONFLICT, ErrorCodes.ADMIN_NOT_A_PLAYER);
        }
    }

    private static Supplier<AdminException> notFound() {
        return () -> new AdminException(HttpStatus.NOT_FOUND, ErrorCodes.USER_NOT_FOUND);
    }
}
