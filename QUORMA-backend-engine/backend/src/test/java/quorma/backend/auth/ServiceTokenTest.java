package quorma.backend.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import quorma.backend.support.ApiTest;

/** Over HTTP with the real security: a service token reads the player's cards and matches, and nothing else. */
class ServiceTokenTest extends ApiTest {

    private String login(String name) throws Exception {
        Reply r = call("POST", "/auth/register", null,
                "{\"username\": \"" + name + "\", \"email\": \"" + name + "@quorma.it\", \"password\": \"password123\"}");
        assertEquals(201, r.status(), r.body().toString());
        return r.body().get("token").asString();
    }

    private String serviceToken(String login) throws Exception {
        Reply r = call("POST", "/auth/service-token", login, "{\"audience\": \"assistants\"}");
        assertEquals(200, r.status(), r.body().toString());
        assertEquals("collection:read matches:read", r.body().get("scope").asString());
        assertEquals(900, r.body().get("expiresInSeconds").asLong());
        return r.body().get("token").asString();
    }

    @Test
    void itOpensTheFourReadsOfThePlayer() throws Exception {
        String service = serviceToken(login("servizio"));
        assertEquals(200, call("GET", "/collection", service, null).status());
        assertEquals(200, call("GET", "/matches", service, null).status());
        assertEquals(200, call("GET", "/matches?page=0&size=5", service, null).status());
        // past the security: the controller answers that the series is not one of the player's
        UUID none = UUID.randomUUID();
        assertEquals("match.not_found", call("GET", "/matches/" + none, service, null).code());
        assertEquals("match.not_found", call("GET", "/matches/" + none + "/games/1/replay", service, null).code());
    }

    @Test
    void itIsRefusedEverywhereElse() throws Exception {
        String service = serviceToken(login("ristretto"));
        for (String[] call : new String[][] {
                {"GET", "/wallet"}, {"GET", "/decks"}, {"GET", "/me/profile"}, {"GET", "/friends"},
                {"POST", "/matches/" + UUID.randomUUID() + "/seen"}, {"PUT", "/me/password"},
                {"POST", "/packs/buy"}, {"GET", "/admin/me"}, {"POST", "/auth/service-token"},
                {"GET", "/no-such-path"}}) {
            Reply r = call(call[0], call[1], service, call[0].equals("GET") ? null : "{}");
            assertEquals(403, r.status(), call[0] + " " + call[1] + " " + r.body());
            assertEquals("auth.forbidden", r.code());
        }
    }

    @Test
    void onlyAPlayerGetsOneAndOnlyForAnAllowedService() throws Exception {
        String login = login("richiesta");
        assertEquals("auth.audience_unknown", call("POST", "/auth/service-token", login, "{\"audience\": \"altro\"}").code());
        assertEquals("validation.failed", call("POST", "/auth/service-token", login, "{}").code());
        assertEquals(401, call("POST", "/auth/service-token", null, "{\"audience\": \"assistants\"}").status());
    }

    @Test
    void theKeysArePublicAndAForgedTokenIsRefused() throws Exception {
        Reply keys = call("GET", "/auth/jwks.json", null, null);
        assertEquals(200, keys.status());
        var key = keys.body().get("keys").get(0);
        assertEquals("EC", key.get("kty").asString());
        assertEquals("P-256", key.get("crv").asString());
        assertFalse(key.has("d"), "never the private part");

        String service = serviceToken(login("firmato"));
        String[] parts = service.split("\\.");
        String tampered = parts[0] + "." + parts[1] + "." + new StringBuilder(parts[2]).reverse();
        assertEquals(401, call("GET", "/collection", tampered, null).status());
        assertTrue(call("GET", "/collection", service, null).status() == 200);
    }
}
