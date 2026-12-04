package quorma.backend.admin;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import quorma.backend.auth.MaxUtf8Bytes;
import quorma.backend.common.ErrorCodes;
import quorma.backend.common.NoBadWords;

/**
 * A new admin: username, email and password follow the registration rules; the reason goes in the audit trail. The new
 * admin should change the password at the first login ({@code PUT /me/password}).
 */
public record AdminCreateRequest(
        @NotBlank(message = ErrorCodes.REQUIRED) @Pattern(regexp = "^[A-Za-z0-9_.-]{3,32}$", message = ErrorCodes.USERNAME_PATTERN) @NoBadWords String username,
        @NotBlank(message = ErrorCodes.REQUIRED) @Email(regexp = "^[^@\\s]+@[^@\\s]+\\.[^@\\s.]{2,}$", message = ErrorCodes.EMAIL_INVALID) @Size(max = 254, message = ErrorCodes.EMAIL_MAX_LENGTH) String email,
        @NotBlank(message = ErrorCodes.REQUIRED) @Size(min = 8, max = 72, message = ErrorCodes.PASSWORD_SIZE) @MaxUtf8Bytes(72) String password,
        @NotBlank(message = ErrorCodes.REQUIRED) @Size(min = 3, max = 200, message = ErrorCodes.REASON_SIZE) String reason) {
}
