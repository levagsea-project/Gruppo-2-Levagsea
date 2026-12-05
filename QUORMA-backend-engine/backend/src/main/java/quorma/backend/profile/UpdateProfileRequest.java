package quorma.backend.profile;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import quorma.backend.common.ErrorCodes;
import quorma.backend.common.NoBadWords;

/** Both fields are replaced. The display name follows the username rules (so it never has spaces to trim), bad words included. */
public record UpdateProfileRequest(
        @NotBlank(message = ErrorCodes.REQUIRED) @Pattern(regexp = "^[A-Za-z0-9_.-]{3,32}$", message = ErrorCodes.DISPLAY_NAME_PATTERN) @NoBadWords String displayName,
        @NotBlank(message = ErrorCodes.REQUIRED) @KnownAvatar(message = ErrorCodes.AVATAR_UNKNOWN) String avatar) {
}
