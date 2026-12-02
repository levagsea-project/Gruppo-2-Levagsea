package quorma.backend.site;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/** A news post as the backoffice sees it: every language, and whether it is shown yet ({@code publishedAt} not in the future). */
public record AdminNews(UUID id, Instant publishedAt, boolean published, Instant createdAt, Instant updatedAt,
                        Map<String, NewsText> texts) {
}
