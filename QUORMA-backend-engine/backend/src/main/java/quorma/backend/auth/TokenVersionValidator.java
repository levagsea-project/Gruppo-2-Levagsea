package quorma.backend.auth;

import java.util.UUID;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import quorma.backend.user.UserRepository;

/**
 * Refuses a token issued before the last password change (or for an account that no longer exists). The token's
 * {@code tv} claim must equal {@code users.token_version}; a token with no claim counts as version 0, so tokens
 * issued before the column existed stay valid until the first password change. One small query per request.
 */
class TokenVersionValidator implements OAuth2TokenValidator<Jwt> {

    static final String CLAIM = "tv";

    private static final OAuth2Error STALE = new OAuth2Error("invalid_token",
            "The token was issued before the last password change.", null);

    private final UserRepository users;

    TokenVersionValidator(UserRepository users) {
        this.users = users;
    }

    @Override
    public OAuth2TokenValidatorResult validate(Jwt jwt) {
        Long claim = jwt.getClaim(CLAIM);
        long issuedWith = claim == null ? 0 : claim;
        UUID id;
        try {
            id = UUID.fromString(jwt.getSubject());
        } catch (IllegalArgumentException | NullPointerException e) {
            return OAuth2TokenValidatorResult.failure(STALE);
        }
        boolean current = users.findTokenVersion(id).map(v -> v == issuedWith).orElse(false);
        return current ? OAuth2TokenValidatorResult.success() : OAuth2TokenValidatorResult.failure(STALE);
    }
}
