package quorma.backend.auth;

import java.time.Duration;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Short-lived, read-only tokens a player hands to a separate service ({@code service-token.*}).
 *
 * @param audiences the services a token may be asked for (the {@code aud} claim); empty turns the endpoint off
 * @param ttl       how long a token lives (at most one hour)
 * @param issuer    the {@code iss} claim
 * @param key       an EC P-256 private key as a JWK (JSON); empty = a new key pair at every start, which suits one
 *                  backend instance: a restart only ends tokens that live minutes anyway
 */
@ConfigurationProperties(prefix = "service-token")
public record ServiceTokenProperties(List<String> audiences, Duration ttl, String issuer, String key) {

    public ServiceTokenProperties {
        audiences = audiences == null ? List.of() : audiences.stream().map(String::strip).filter(a -> !a.isEmpty()).toList();
        ttl = ttl == null ? Duration.ofMinutes(15) : ttl;
        if (ttl.isNegative() || ttl.isZero() || ttl.compareTo(Duration.ofHours(1)) > 0) {
            throw new IllegalStateException("service-token.ttl must be between 1 second and 1 hour");
        }
        issuer = issuer == null || issuer.isBlank() ? "quorma-backend" : issuer.strip();
        key = key == null ? "" : key.strip();
    }
}
