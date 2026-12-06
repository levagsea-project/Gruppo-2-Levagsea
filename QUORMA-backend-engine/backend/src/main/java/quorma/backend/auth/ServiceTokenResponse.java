package quorma.backend.auth;

/** A service token: send it as a Bearer token to the service; it opens only what {@code scope} names. */
public record ServiceTokenResponse(String token, String tokenType, long expiresInSeconds, String scope) {
}
