package quorma.backend.admin;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import quorma.backend.auth.JwtService;
import quorma.backend.catalogue.publish.SystemUser;
import quorma.backend.support.ApiTest;
import quorma.backend.user.Role;
import quorma.backend.user.User;
import quorma.backend.user.UserRepository;

/** The first admin made at startup from the environment, and an admin creating another admin over HTTP. */
class AdminAccountTest extends ApiTest {

    @Autowired
    AdminBootstrap bootstrap;
    @Autowired
    SystemUser systemUser;
    @Autowired
    UserRepository users;
    @Autowired
    JwtService jwt;

    private static AdminBootstrapProperties props(String username, String email, String password) {
        return new AdminBootstrapProperties(username, email, password);
    }

    private String login(String username, String password) throws Exception {
        Reply r = call("POST", "/auth/login", null,
                "{\"username\": \"" + username + "\", \"password\": \"" + password + "\"}");
        assertEquals(200, r.status(), r.body().toString());
        return r.body().get("token").asString();
    }

    private String adminToken() {
        return jwt.issue(users.save(new User("capo", "capo@quorma.it", "x", Role.ADMIN, 0, "capo", "atona")));
    }

    // --- the first admin --------------------------------------------------------------------------------------------

    @Test
    void theFirstAdminIsCreatedOnceAndCanLogIn() throws Exception {
        systemUser.id(); // the catalogue bootstrap's own admin does not count as the first admin
        assertEquals(AdminBootstrap.Outcome.CREATED, bootstrap.bootstrap(props("primo", "primo@quorma.it", "password123")));

        User admin = users.findByUsernameIgnoreCase("primo").orElseThrow();
        assertEquals(Role.ADMIN, admin.getRole());
        assertEquals(0, admin.getCredits());
        assertEquals(0, count("credit_transactions"), "an admin gets no registration bonus");
        assertEquals(0, count("admin_actions"));
        assertEquals(200, call("GET", "/admin/me", login("primo", "password123"), null).status());

        // a second start, even with other values, changes nothing: a password changed later is never overwritten
        assertEquals(AdminBootstrap.Outcome.ALREADY_THERE, bootstrap.bootstrap(props("primo", "primo@quorma.it", "altrapass1")));
        assertEquals(AdminBootstrap.Outcome.ALREADY_THERE, bootstrap.bootstrap(props("secondo", "secondo@quorma.it", "password123")));
        // the password removed after the first start, as advised: not a problem
        assertEquals(AdminBootstrap.Outcome.ALREADY_THERE, bootstrap.bootstrap(props("primo", "primo@quorma.it", "")));
        assertTrue(users.findByUsernameIgnoreCase("secondo").isEmpty());
        login("primo", "password123");
    }

    @Test
    void missingOrInvalidValuesCreateNothing() {
        assertEquals(AdminBootstrap.Outcome.OFF, bootstrap.bootstrap(props(null, null, null)));
        assertEquals(AdminBootstrap.Outcome.INCOMPLETE, bootstrap.bootstrap(props("primo", "", "password123")));
        assertEquals(AdminBootstrap.Outcome.INVALID, bootstrap.bootstrap(props("primo", "primo@quorma.it", "corta")));
        assertEquals(AdminBootstrap.Outcome.INVALID, bootstrap.bootstrap(props("no spazi", "primo@quorma.it", "password123")));
        assertEquals(AdminBootstrap.Outcome.INVALID, bootstrap.bootstrap(props("primo", "non-una-email", "password123")));
        assertEquals(0, count("users"));
    }

    @Test
    void aNameOrAnAddressOfAnotherAccountCreatesNothing() throws Exception {
        assertEquals(201, call("POST", "/auth/register", null,
                "{\"username\": \"giocatore\", \"email\": \"g@quorma.it\", \"password\": \"password123\"}").status());
        assertEquals(AdminBootstrap.Outcome.FAILED, bootstrap.bootstrap(props("giocatore", "altro@quorma.it", "password123")));
        assertEquals(AdminBootstrap.Outcome.FAILED, bootstrap.bootstrap(props("primo", "G@quorma.it", "password123")));
        assertEquals(AdminBootstrap.Outcome.FAILED, bootstrap.bootstrap(props("sistema", "s@quorma.it", "password123")));
        assertEquals(Role.PLAYER, users.findByUsernameIgnoreCase("giocatore").orElseThrow().getRole());
    }

    // --- an admin creates an admin ----------------------------------------------------------------------------------

    @Test
    void anAdminCreatesAnAdminWhoLogsInAndChangesThePassword() throws Exception {
        String admin = adminToken();
        Reply created = call("POST", "/admin/admins", admin,
                "{\"username\": \"nuovo\", \"email\": \"nuovo@quorma.it\", \"password\": \"provvisoria1\", \"reason\": \"Aiuto per il torneo\"}");
        assertEquals(201, created.status(), created.body().toString());
        assertEquals("nuovo", created.body().get("username").asString());
        assertEquals("ADMIN", created.body().get("role").asString());

        Reply audit = call("GET", "/admin/audit", admin, null);
        assertEquals("ADMIN_CREATED", audit.body().get("items").get(0).get("action").asString());
        assertEquals("capo", audit.body().get("items").get(0).get("adminUsername").asString());
        assertEquals("nuovo", audit.body().get("items").get(0).get("targetUsername").asString());

        // the new admin replaces the password it was given: the old one and the old token stop working
        String first = login("nuovo", "provvisoria1");
        Reply changed = call("PUT", "/me/password", first,
                "{\"currentPassword\": \"provvisoria1\", \"newPassword\": \"tuttamia123\"}");
        assertEquals(200, changed.status(), changed.body().toString());
        assertEquals("ADMIN", changed.body().get("role").asString());
        assertEquals(401, call("GET", "/admin/me", first, null).status());
        assertEquals(200, call("GET", "/admin/me", changed.body().get("token").asString(), null).status());
        assertEquals(401, call("POST", "/auth/login", null, "{\"username\": \"nuovo\", \"password\": \"provvisoria1\"}").status());
        login("nuovo", "tuttamia123");
        // the rest of /me stays for players
        assertEquals(403, call("PUT", "/me/email", changed.body().get("token").asString(),
                "{\"email\": \"altro@quorma.it\", \"currentPassword\": \"tuttamia123\"}").status());
    }

    @Test
    void anAdminGivesAnotherAdminANewPassword() throws Exception {
        String admin = adminToken();
        call("POST", "/admin/admins", admin,
                "{\"username\": \"smemorato\", \"email\": \"s@quorma.it\", \"password\": \"vecchia123\", \"reason\": \"prova\"}");
        String id = users.findByUsernameIgnoreCase("smemorato").orElseThrow().getId().toString();
        String oldSession = login("smemorato", "vecchia123");

        Reply reset = call("PUT", "/admin/admins/" + id + "/password", admin,
                "{\"password\": \"provvisoria9\", \"reason\": \"Password dimenticata\"}");
        assertEquals(200, reset.status(), reset.body().toString());
        assertEquals(401, call("GET", "/admin/me", oldSession, null).status(), "the old sessions end");
        assertEquals(401, call("POST", "/auth/login", null, "{\"username\": \"smemorato\", \"password\": \"vecchia123\"}").status());
        login("smemorato", "provvisoria9");
        assertEquals("ADMIN_PASSWORD_RESET", call("GET", "/admin/audit", admin, null).body().get("items").get(0).get("action").asString());
    }

    @Test
    void theResetIsOnlyForOtherAdmins() throws Exception {
        String admin = adminToken();
        String self = users.findByUsernameIgnoreCase("capo").orElseThrow().getId().toString();
        String player = call("POST", "/auth/register", null,
                "{\"username\": \"giocatore\", \"email\": \"g@quorma.it\", \"password\": \"password123\"}").body().get("token").asString();
        String playerId = users.findByUsernameIgnoreCase("giocatore").orElseThrow().getId().toString();
        String system = systemUser.id().toString();
        String body = "{\"password\": \"provvisoria9\", \"reason\": \"prova\"}";

        assertEquals("admin.own_password", call("PUT", "/admin/admins/" + self + "/password", admin, body).code());
        assertEquals("admin.not_an_admin", call("PUT", "/admin/admins/" + playerId + "/password", admin, body).code());
        assertEquals("admin.not_an_admin", call("PUT", "/admin/admins/" + system + "/password", admin, body).code());
        assertEquals(404, call("PUT", "/admin/admins/00000000-0000-0000-0000-000000000000/password", admin, body).status());
        assertEquals(400, call("PUT", "/admin/admins/" + self + "/password", admin, "{\"password\": \"corta\", \"reason\": \"prova\"}").status());
        assertEquals(403, call("PUT", "/admin/admins/" + self + "/password", player, body).status());
        assertEquals(0, count("admin_actions"));
    }

    @Test
    void takenNamesBadValuesAndPlayersAreRefused() throws Exception {
        String admin = adminToken();
        String player = call("POST", "/auth/register", null,
                "{\"username\": \"giocatore\", \"email\": \"g@quorma.it\", \"password\": \"password123\"}").body().get("token").asString();

        Reply taken = call("POST", "/admin/admins", admin,
                "{\"username\": \"Giocatore\", \"email\": \"x@quorma.it\", \"password\": \"password123\", \"reason\": \"prova\"}");
        assertEquals(409, taken.status());
        assertEquals("auth.username_taken", taken.code());
        Reply system = call("POST", "/admin/admins", admin,
                "{\"username\": \"sistema\", \"email\": \"s@quorma.it\", \"password\": \"password123\", \"reason\": \"prova\"}");
        assertEquals("auth.username_taken", system.code());
        Reply email = call("POST", "/admin/admins", admin,
                "{\"username\": \"nuovo\", \"email\": \"G@quorma.it\", \"password\": \"password123\", \"reason\": \"prova\"}");
        assertEquals(409, email.status());
        assertEquals("auth.email_taken", email.code());

        Reply invalid = call("POST", "/admin/admins", admin,
                "{\"username\": \"nuovo\", \"email\": \"nuovo@quorma.it\", \"password\": \"corta\"}");
        assertEquals(400, invalid.status());
        assertEquals("validation.password.size", invalid.body().path("fieldErrors").path("password").path("code").asString());
        assertEquals("validation.required", invalid.body().path("fieldErrors").path("reason").path("code").asString());

        assertEquals(403, call("POST", "/admin/admins", player,
                "{\"username\": \"nuovo\", \"email\": \"nuovo@quorma.it\", \"password\": \"password123\", \"reason\": \"prova\"}").status());
        assertEquals(401, call("POST", "/admin/admins", null,
                "{\"username\": \"nuovo\", \"email\": \"nuovo@quorma.it\", \"password\": \"password123\", \"reason\": \"prova\"}").status());
        assertTrue(users.findByUsernameIgnoreCase("nuovo").isEmpty());
        assertEquals(0, count("admin_actions"));
    }
}
