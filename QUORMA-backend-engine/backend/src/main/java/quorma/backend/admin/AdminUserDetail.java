package quorma.backend.admin;

import java.time.Instant;
import java.util.UUID;

/** One account with the size of what it owns and did. */
public record AdminUserDetail(UUID id, String username, String displayName, String email, String role, long credits,
                              Instant createdAt, Instant lastLoginAt, Instant disabledAt, long cards, long decks,
                              long packsBought, long seriesPlayed, long tradesProposed, long tradesReceived) {
}
