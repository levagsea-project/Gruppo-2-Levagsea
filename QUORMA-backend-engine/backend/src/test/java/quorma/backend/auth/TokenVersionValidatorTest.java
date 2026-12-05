package quorma.backend.auth;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import quorma.backend.user.UserRepository;

/** A token is valid only with the token version the account has now; no claim means version 0. */
class TokenVersionValidatorTest {

    private final UserRepository users = mock(UserRepository.class);
    private final TokenVersionValidator validator = new TokenVersionValidator(users);
    private final UUID id = UUID.randomUUID();

    private Jwt token(String subject, Long version) {
        Jwt.Builder b = Jwt.withTokenValue("t").header("alg", "HS256").subject(subject)
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(60));
        if (version != null) {
            b.claim(TokenVersionValidator.CLAIM, version);
        }
        return b.build();
    }

    @Test
    void theCurrentVersionPasses() {
        when(users.findTokenVersion(id)).thenReturn(Optional.of(2));
        assertFalse(validator.validate(token(id.toString(), 2L)).hasErrors());
    }

    @Test
    void anOlderVersionIsRefused() {
        when(users.findTokenVersion(id)).thenReturn(Optional.of(2));
        assertTrue(validator.validate(token(id.toString(), 1L)).hasErrors());
    }

    @Test
    void aTokenWithNoClaimIsVersionZero() {
        when(users.findTokenVersion(id)).thenReturn(Optional.of(0));
        assertFalse(validator.validate(token(id.toString(), null)).hasErrors());
        when(users.findTokenVersion(id)).thenReturn(Optional.of(1));
        assertTrue(validator.validate(token(id.toString(), null)).hasErrors());
    }

    @Test
    void anUnknownAccountIsRefused() {
        when(users.findTokenVersion(id)).thenReturn(Optional.empty());
        assertTrue(validator.validate(token(id.toString(), 0L)).hasErrors());
    }

    @Test
    void aSubjectThatIsNotAnIdIsRefused() {
        assertTrue(validator.validate(token("not-a-uuid", 0L)).hasErrors());
    }
}
