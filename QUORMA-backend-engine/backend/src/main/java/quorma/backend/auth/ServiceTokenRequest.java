package quorma.backend.auth;

import jakarta.validation.constraints.NotBlank;
import quorma.backend.common.ErrorCodes;

/** The service the token is for (its {@code aud} claim), one of {@code service-token.audiences}. */
public record ServiceTokenRequest(@NotBlank(message = ErrorCodes.REQUIRED) String audience) {
}
