package quorma.backend.auth;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.access.AccessDeniedHandler;
import quorma.backend.common.ErrorCodes;
import tools.jackson.databind.json.JsonMapper;

/**
 * The refusals of the security filter (401 and 403) in the same ProblemDetail shape as every other error, so a client
 * reads a {@code code} instead of an empty body. They happen before any controller, so no exception handler sees them.
 */
final class SecurityErrorWriter {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private SecurityErrorWriter() {
    }

    /** 401 {@code auth.unauthorized}: no token, or one that is expired, malformed or revoked. */
    static AuthenticationEntryPoint unauthorized() {
        return (request, response, e) -> {
            response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Bearer");
            write(response, HttpStatus.UNAUTHORIZED, ErrorCodes.UNAUTHORIZED);
        };
    }

    /** 403 {@code auth.forbidden}: a valid token whose role may not call that path (a player on /admin, an admin on /decks). */
    static AccessDeniedHandler forbidden() {
        return (request, response, e) -> write(response, HttpStatus.FORBIDDEN, ErrorCodes.FORBIDDEN);
    }

    private static void write(HttpServletResponse response, HttpStatus status, String code) throws IOException {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", "about:blank");
        body.put("title", status.getReasonPhrase());
        body.put("status", status.value());
        body.put("detail", code);
        body.put("code", code);
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        MAPPER.writeValue(response.getOutputStream(), body);
    }
}
