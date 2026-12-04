package quorma.backend.site;

import java.time.Instant;
import java.util.UUID;

/** A contact message as the backoffice sees it. {@code status} is {@code NEW} or {@code HANDLED}; {@code handledBy} is the admin's username. */
public record AdminContactMessage(UUID id, String topic, String email, String subject, String message, String status,
                                  Instant createdAt, String handledBy, Instant handledAt) {
}
