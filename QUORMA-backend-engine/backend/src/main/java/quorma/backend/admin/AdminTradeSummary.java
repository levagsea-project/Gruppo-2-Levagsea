package quorma.backend.admin;

import java.time.Instant;
import java.util.UUID;

/** A trade between two players. {@code offered} is how many cards the proposer gives, {@code requested} how many they ask for. */
public record AdminTradeSummary(UUID id, String status, UUID proposerId, String proposerUsername, UUID recipientId,
                                String recipientUsername, long offered, long requested, Instant createdAt,
                                Instant resolvedAt) {
}
