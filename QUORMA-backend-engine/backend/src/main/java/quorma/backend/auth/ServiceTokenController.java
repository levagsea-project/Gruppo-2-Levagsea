package quorma.backend.auth;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/auth")
@Tag(name = "Service tokens", description = "Short-lived, read-only tokens a player gives to a separate service (the "
        + "assistants), so it can read that player's cards and matches without the login token. A service token is "
        + "accepted only by `GET /collection`, `GET /matches`, `GET /matches/{seriesId}` and "
        + "`GET /matches/{seriesId}/games/{n}/replay`; every other endpoint answers 403 `auth.forbidden`.")
public class ServiceTokenController {

    private final ServiceTokenService tokens;

    public ServiceTokenController(ServiceTokenService tokens) {
        this.tokens = tokens;
    }

    @PostMapping("/service-token")
    @Operation(operationId = "issueServiceToken", summary = "Get a service token",
            description = "Called with the player's login token. Returns an ES256 token for the named service "
                    + "(`audience`), valid for `expiresInSeconds` (15 minutes by default), with `scope` = "
                    + "`collection:read matches:read`. Its claims are `iss`, `aud`, `sub` (the player's id), `iat`, "
                    + "`exp` and `scope`: no username, email or role. A password change does not end it; it expires. "
                    + "Ask for a new one before `exp`. Players only.")
    @ApiResponse(responseCode = "200", description = "The token")
    @ApiResponse(responseCode = "400", description = "No audience, or one that is not allowed. Body `code`: "
            + "validation.failed or auth.audience_unknown", content = @Content)
    @ApiResponse(responseCode = "401", description = "No login token, or an expired one. Body `code`: auth.unauthorized", content = @Content)
    @ApiResponse(responseCode = "403", description = "An admin, or a service token. Body `code`: auth.forbidden", content = @Content)
    public ServiceTokenResponse issue(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ServiceTokenRequest request) {
        return tokens.issue(UUID.fromString(jwt.getSubject()), request.audience());
    }

    @GetMapping("/jwks.json")
    @SecurityRequirements
    @Operation(operationId = "getServiceTokenKeys", summary = "Public keys of the service tokens",
            description = "A JSON Web Key Set: the services check a token's signature against the key whose `kid` "
                    + "matches its header. Public. The key may change when the backend restarts: on an unknown `kid`, "
                    + "fetch the set again.")
    @ApiResponse(responseCode = "200", description = "The key set (`keys`)")
    public ResponseEntity<Map<String, Object>> keys() {
        return ResponseEntity.ok().cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic())
                .body(tokens.publicKeys());
    }
}
