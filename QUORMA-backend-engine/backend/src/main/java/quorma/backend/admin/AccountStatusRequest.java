package quorma.backend.admin;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import quorma.backend.common.ErrorCodes;

/** {@code disabled: true} closes the account, {@code false} reopens it. The reason goes in the audit trail. */
public record AccountStatusRequest(
        @NotNull(message = ErrorCodes.REQUIRED) Boolean disabled,
        @NotBlank(message = ErrorCodes.REQUIRED) @Size(min = 3, max = 200, message = ErrorCodes.REASON_SIZE) String reason) {
}
