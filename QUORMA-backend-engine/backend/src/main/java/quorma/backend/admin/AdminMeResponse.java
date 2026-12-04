package quorma.backend.admin;

import java.util.UUID;

/** Who the caller is, for a backoffice that wants to know whether to show itself. */
public record AdminMeResponse(UUID id, String username, String email, String role) {
}
