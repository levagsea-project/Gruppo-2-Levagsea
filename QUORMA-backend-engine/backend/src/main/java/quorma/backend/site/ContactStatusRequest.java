package quorma.backend.site;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import quorma.backend.common.ErrorCodes;

/** {@code NEW} or {@code HANDLED}. */
public record ContactStatusRequest(
        @NotBlank(message = ErrorCodes.REQUIRED) @Pattern(regexp = "NEW|HANDLED", message = ErrorCodes.STATUS_UNKNOWN) String status) {
}
