package quorma.backend.site;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import quorma.backend.common.ErrorCodes;

/** The text of a news post in one language. {@code summary} is a sentence for the home page, {@code body} the full text. */
public record NewsText(
        @NotBlank(message = ErrorCodes.REQUIRED) @Size(max = 120, message = ErrorCodes.TITLE_MAX_LENGTH) String title,
        @Size(max = 500, message = ErrorCodes.SUMMARY_MAX_LENGTH) String summary,
        @Size(max = 20000, message = ErrorCodes.BODY_MAX_LENGTH) String body) {
}
