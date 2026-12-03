package quorma.backend.site;

import java.util.UUID;

/** The answer to a contact message: its id, so the sender can quote it. */
public record ContactReceipt(UUID id) {
}
