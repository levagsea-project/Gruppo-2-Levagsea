package quorma.backend.site;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import java.time.Instant;
import java.util.Map;
import quorma.backend.common.ErrorCodes;

/**
 * A news post. {@code publishedAt} left out means now; a date in the future keeps the post hidden until then.
 * {@code texts} is by language tag ({@code it}, {@code en}, {@code pt-BR}) and must have Italian.
 */
public record NewsRequest(
        Instant publishedAt,
        @NotEmpty(message = ErrorCodes.REQUIRED) Map<String, @Valid NewsText> texts) {
}
