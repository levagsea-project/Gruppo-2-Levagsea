package quorma.backend.auth;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.KeyUse;
import com.nimbusds.jose.jwk.gen.ECKeyGenerator;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import java.text.ParseException;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.stereotype.Service;
import quorma.backend.common.ErrorCodes;

/**
 * Issues and checks the service tokens: ES256, claims {@code iss}, {@code aud} (one allowed service), {@code sub}
 * (the player's id), {@code iat}, {@code exp} and {@code scope}. No username, role or token version: the token
 * reads one player's cards and matches and nothing else ({@link SecurityConfig} accepts it only there), and its
 * short life stands in for the revocation a password change gives login tokens. The public key is published at
 * {@code GET /auth/jwks.json} so the service checks tokens itself.
 */
@Service
public class ServiceTokenService {

    /** What every service token may do; {@link SecurityConfig} maps each to the GETs it opens. */
    public static final String SCOPE = "collection:read matches:read";

    private static final OAuth2Error BAD_TOKEN = new OAuth2Error("invalid_token", "Not a valid service token.", null);

    private final ServiceTokenProperties props;
    private final ECKey key;
    private final JwtEncoder encoder;
    private final NimbusJwtDecoder decoder;

    public ServiceTokenService(ServiceTokenProperties props) {
        this.props = props;
        this.key = props.key().isEmpty() ? generate() : parse(props.key());
        this.encoder = new NimbusJwtEncoder(new ImmutableJWKSet<>(new JWKSet(key)));
        this.decoder = NimbusJwtDecoder.withJwkSource(new ImmutableJWKSet<>(new JWKSet(key.toPublicJWK())))
                .jwsAlgorithm(SignatureAlgorithm.ES256).build();
        this.decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer(props.issuer()), this::validate));
    }

    private static ECKey generate() {
        try {
            return new ECKeyGenerator(Curve.P_256).keyUse(KeyUse.SIGNATURE).algorithm(JWSAlgorithm.ES256)
                    .keyID(UUID.randomUUID().toString()).generate();
        } catch (JOSEException e) {
            throw new IllegalStateException("cannot generate the service token key", e);
        }
    }

    private static ECKey parse(String json) {
        try {
            ECKey k = ECKey.parse(json);
            if (!Curve.P_256.equals(k.getCurve()) || !k.isPrivate() || k.getKeyID() == null) {
                throw new IllegalStateException("service-token.key must be a private EC P-256 JWK with a kid");
            }
            return k;
        } catch (ParseException e) {
            throw new IllegalStateException("service-token.key is not a JWK", e);
        }
    }

    private OAuth2TokenValidatorResult validate(Jwt jwt) {
        List<String> aud = jwt.getAudience();
        boolean audienceOk = aud != null && aud.size() == 1 && props.audiences().contains(aud.getFirst());
        boolean scopeOk = SCOPE.equals(jwt.getClaimAsString("scope"));
        boolean subjectOk;
        try {
            UUID.fromString(jwt.getSubject());
            subjectOk = true;
        } catch (IllegalArgumentException | NullPointerException e) {
            subjectOk = false;
        }
        return audienceOk && scopeOk && subjectOk && jwt.getExpiresAt() != null
                ? OAuth2TokenValidatorResult.success()
                : OAuth2TokenValidatorResult.failure(BAD_TOKEN);
    }

    /** A token for one of the allowed services, for the player {@code userId}; 400 for any other audience. */
    public ServiceTokenResponse issue(UUID userId, String audience) {
        if (!props.audiences().contains(audience)) {
            throw new AuthException(HttpStatus.BAD_REQUEST, ErrorCodes.AUDIENCE_UNKNOWN);
        }
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer(props.issuer())
                .audience(List.of(audience))
                .subject(userId.toString())
                .issuedAt(now)
                .expiresAt(now.plus(props.ttl()))
                .claim("scope", SCOPE)
                .build();
        JwsHeader header = JwsHeader.with(SignatureAlgorithm.ES256).keyId(key.getKeyID()).build();
        String token = encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
        return new ServiceTokenResponse(token, "Bearer", props.ttl().toSeconds(), SCOPE);
    }

    /** Checks a service token: signature, issuer, audience, scope, expiry. */
    JwtDecoder decoder() {
        return decoder;
    }

    /** The public key set ({@code keys}: the one key in use). */
    public Map<String, Object> publicKeys() {
        return new JWKSet(key.toPublicJWK()).toJSONObject();
    }
}
