package quorma.backend.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import quorma.backend.support.ApiTest;

/** Over HTTP with the real security: a password change ends the sessions opened before it, and gives this one a new token. */
class PasswordChangeSessionsTest extends ApiTest {

    private String token(Reply r) {
        assertTrue(r.status() == 200 || r.status() == 201, r.status() + " " + r.body());
        return r.body().get("token").asString();
    }

    @Test
    void aPasswordChangeRefusesTheOlderTokensAndAnswersWithANewOne() throws Exception {
        String first = token(call("POST", "/auth/register", null,
                "{\"username\": \"sessioni\", \"email\": \"sessioni@quorma.it\", \"password\": \"password123\"}"));
        String otherDevice = token(call("POST", "/auth/login", null, "{\"username\": \"sessioni\", \"password\": \"password123\"}"));
        assertEquals(200, call("GET", "/wallet", first, null).status());
        assertEquals(200, call("GET", "/wallet", otherDevice, null).status());

        Reply changed = call("PUT", "/me/password", first,
                "{\"currentPassword\": \"password123\", \"newPassword\": \"password456\"}");
        String fresh = token(changed);
        assertNotEquals(first, fresh);
        assertEquals("sessioni", changed.body().get("username").asString());
        assertEquals("PLAYER", changed.body().get("role").asString());

        assertEquals(401, call("GET", "/wallet", first, null).status(), "the token that made the change is refused");
        assertEquals(401, call("GET", "/wallet", otherDevice, null).status(), "so is the one of another device");
        assertEquals(200, call("GET", "/wallet", fresh, null).status(), "the new one works");

        // a login with the new password works; the old password does not
        assertEquals(200, call("GET", "/wallet", token(call("POST", "/auth/login", null,
                "{\"username\": \"sessioni\", \"password\": \"password456\"}")), null).status());
        assertEquals(401, call("POST", "/auth/login", null, "{\"username\": \"sessioni\", \"password\": \"password123\"}").status());
    }

    @Test
    void aWrongCurrentPasswordKeepsEveryToken() throws Exception {
        String t = token(call("POST", "/auth/register", null,
                "{\"username\": \"invariato\", \"email\": \"invariato@quorma.it\", \"password\": \"password123\"}"));
        assertEquals(403, call("PUT", "/me/password", t,
                "{\"currentPassword\": \"sbagliata1\", \"newPassword\": \"password456\"}").status());
        assertEquals(200, call("GET", "/wallet", t, null).status());
    }
}
