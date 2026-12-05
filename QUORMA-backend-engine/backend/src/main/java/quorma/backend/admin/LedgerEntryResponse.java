package quorma.backend.admin;

import java.time.Instant;
import java.util.UUID;

/** One credit movement. {@code referenceType} / {@code referenceId} say what caused it (a pack, a trade, an admin action). */
public record LedgerEntryResponse(UUID id, long amount, long balanceAfter, String type, String referenceType,
                                  UUID referenceId, Instant createdAt) {
}
