package quorma.backend.admin;

import java.time.Instant;
import java.util.UUID;

/** A row of the user list. {@code disabledAt} is null while the account is active. */
public record AdminUserSummary(UUID id, String username, String displayName, String email, String role, long credits,
                               Instant createdAt, Instant lastLoginAt, Instant disabledAt) {
}
