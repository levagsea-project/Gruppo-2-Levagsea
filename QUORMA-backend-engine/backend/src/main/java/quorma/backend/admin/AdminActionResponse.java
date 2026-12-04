package quorma.backend.admin;

import java.time.Instant;
import java.util.UUID;

/** One thing an admin did to an account: a player's, or a new admin's ({@code ADMIN_CREATED}). {@code amount} only for a credit adjustment. */
public record AdminActionResponse(UUID id, String action, UUID adminId, String adminUsername, UUID targetUserId,
                                  String targetUsername, Long amount, String reason, Instant createdAt) {
}
