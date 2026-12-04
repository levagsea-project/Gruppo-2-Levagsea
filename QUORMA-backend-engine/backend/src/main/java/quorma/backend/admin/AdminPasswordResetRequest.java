package quorma.backend.admin;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import quorma.backend.auth.MaxUtf8Bytes;
import quorma.backend.common.ErrorCodes;

/** A new password for another admin (the registration rules); the reason goes in the audit trail. */
public record AdminPasswordResetRequest(
        @NotBlank(message = ErrorCodes.REQUIRED) @Size(min = 8, max = 72, message = ErrorCodes.PASSWORD_SIZE) @MaxUtf8Bytes(72) String password,
        @NotBlank(message = ErrorCodes.REQUIRED) @Size(min = 3, max = 200, message = ErrorCodes.REASON_SIZE) String reason) {
}
