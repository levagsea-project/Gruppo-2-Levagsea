package quorma.backend.admin;

import java.time.Instant;
import java.util.UUID;

/**
 * One publish of one faction's snapshot. {@code reactivated} means the snapshot already existed and was brought back;
 * {@code source} is {@code seed}, {@code api} or {@code batch}.
 */
public record AdminPublicationResponse(UUID id, Instant publishedAt, String faction, UUID snapshotId,
                                       String versionLabel, UUID basedOnId, String source, boolean reactivated,
                                       UUID draftId, UUID publishedBy, String publishedByUsername, String note) {
}
