package quorma.backend.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.gen.ECKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;

/** The service token decoder, with a known key: what it accepts and what it refuses. */
class ServiceTokenServiceTest {

    private final ECKey key = generate();
    private final ServiceTokenService service = new ServiceTokenService(
            new ServiceTokenProperties(List.of("assistants"), Duration.ofMinutes(15), "quorma-backend", key.toJSONString()));

    private static ECKey generate() {
        try {
            return new ECKeyGenerator(Curve.P_256).keyID("test").generate();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private String sign(ECKey with, Consumer<JWTClaimsSet.Builder> change) throws Exception {
        Instant now = Instant.now();
        JWTClaimsSet.Builder claims = new JWTClaimsSet.Builder().issuer("quorma-backend").audience("assistants")
                .subject(UUID.randomUUID().toString()).issueTime(Date.from(now))
                .expirationTime(Date.from(now.plusSeconds(600))).claim("scope", ServiceTokenService.SCOPE);
        change.accept(claims);
        SignedJWT jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.ES256).keyID(with.getKeyID()).build(), claims.build());
        jwt.sign(new ECDSASigner(with));
        return jwt.serialize();
    }

    @Test
    void anIssuedTokenDecodesWithItsClaims() {
        UUID player = UUID.randomUUID();
        Jwt jwt = service.decoder().decode(service.issue(player, "assistants").token());
        assertEquals(player.toString(), jwt.getSubject());
        assertEquals(List.of("assistants"), jwt.getAudience());
        assertEquals(ServiceTokenService.SCOPE, jwt.getClaimAsString("scope"));
        assertEquals(Duration.ofMinutes(15), Duration.between(jwt.getIssuedAt(), jwt.getExpiresAt()));
        assertNull(jwt.getClaimAsString("role"));
        assertNull(jwt.getClaimAsString("username"));
    }

    @Test
    void itRefusesExpiredForeignAndWidenedTokens() throws Exception {
        service.decoder().decode(sign(key, c -> { })); // the same claims, untouched, pass
        Instant past = Instant.now().minus(Duration.ofHours(1));
        for (String bad : List.of(
                sign(key, c -> c.issueTime(Date.from(past)).expirationTime(Date.from(past.plusSeconds(60)))),
                sign(key, c -> c.audience("altro")),
                sign(key, c -> c.audience(List.of("assistants", "altro"))),
                sign(key, c -> c.claim("scope", ServiceTokenService.SCOPE + " packs:write")),
                sign(key, c -> c.issuer("altro")),
                sign(key, c -> c.subject("non-un-id")),
                sign(generate(), c -> { }))) {
            assertThrows(JwtException.class, () -> service.decoder().decode(bad));
        }
    }

    @Test
    void anUnknownAudienceIsRefusedAtIssue() {
        AuthException e = assertThrows(AuthException.class, () -> service.issue(UUID.randomUUID(), "altro"));
        assertEquals("auth.audience_unknown", e.code());
    }
}
