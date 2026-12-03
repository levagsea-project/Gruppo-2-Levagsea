package quorma.backend.admin;

import java.time.Instant;
import java.util.UUID;

/** A series between two players. {@code outcome} is null until it is finished, otherwise {@code A_WIN}, {@code B_WIN} or {@code DRAW} seen from player A (the one who started it). */
public record AdminSeriesSummary(UUID id, String kind, String status, String outcome, UUID playerAId,
                                 String playerAUsername, UUID playerBId, String playerBUsername, long games,
                                 Instant createdAt, Instant finishedAt) {
}
