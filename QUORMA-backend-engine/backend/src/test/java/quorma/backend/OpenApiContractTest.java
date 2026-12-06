package quorma.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import quorma.backend.support.ApiTest;
import tools.jackson.databind.JsonNode;

/**
 * The OpenAPI document is the contract with the Web team, and a change to it is a breaking change to tell them about.
 * This test lists every method and path the running backend publishes and compares it with the list below, so adding,
 * removing or renaming an endpoint fails here until the list is updated.
 * It also checks the properties of the contract that the card API promises.
 */
class OpenApiContractTest extends ApiTest {

    private static final List<String> EXPECTED = List.of(
            "DELETE /admin/catalogue/drafts/{id}",
            "DELETE /admin/catalogue/drafts/{id}/items/{type}/{key}",
            "DELETE /admin/catalogue/pack-types/{code}",
            "DELETE /admin/catalogue/sets/{code}/cards/{cardCode}",
            "DELETE /admin/contact/{id}",
            "DELETE /admin/news/{id}",
            "DELETE /blocks/{username}",
            "DELETE /decks/{id}",
            "DELETE /friends/{username}",
            "GET /admin/audit",
            "GET /admin/catalogue/draft",
            "GET /admin/catalogue/drafts/{id}",
            "GET /admin/catalogue/drafts/{id}/preview",
            "GET /admin/catalogue/export",
            "GET /admin/catalogue/pack-types",
            "GET /admin/catalogue/publications",
            "GET /admin/catalogue/sets",
            "GET /admin/contact",
            "GET /admin/contact/{id}",
            "GET /admin/matches",
            "GET /admin/me",
            "GET /admin/news",
            "GET /admin/news/{id}",
            "GET /admin/stats/economy",
            "GET /admin/stats/growth",
            "GET /admin/stats/platform",
            "GET /admin/stats/rewards",
            "GET /admin/telemetry/cards",
            "GET /admin/trades",
            "GET /admin/trades/{id}",
            "GET /admin/users",
            "GET /admin/users/{id}",
            "GET /admin/users/{id}/ledger",
            "GET /auth/jwks.json",
            "GET /avatars",
            "GET /blocks",
            "GET /cards",
            "GET /challenges",
            "GET /challenges/{id}",
            "GET /collection",
            "GET /decks",
            "GET /decks/play-status",
            "GET /decks/{id}",
            "GET /friends",
            "GET /friends/requests",
            "GET /friends/{username}/collection",
            "GET /glossary",
            "GET /labels/{locale}",
            "GET /matches",
            "GET /matches/{seriesId}",
            "GET /matches/{seriesId}/games/{n}/replay",
            "GET /me/profile",
            "GET /me/settings",
            "GET /me/stats",
            "GET /me/stats/cards",
            "GET /news",
            "GET /news/{id}",
            "GET /packs",
            "GET /packs/unopened",
            "GET /ranked/me",
            "GET /rooms",
            "GET /rooms/mine",
            "GET /ruleset",
            "GET /trades",
            "GET /trades/{id}",
            "GET /users/search",
            "GET /users/{username}/profile",
            "GET /users/{username}/stats",
            "GET /wallet",
            "POST /admin/admins",
            "POST /admin/catalogue/abilities/describe",
            "POST /admin/catalogue/drafts",
            "POST /admin/catalogue/drafts/{id}/publish",
            "POST /admin/catalogue/drafts/{id}/rebase",
            "POST /admin/catalogue/drift",
            "POST /admin/catalogue/import",
            "POST /admin/news",
            "POST /admin/users/{id}/credits",
            "POST /auth/login",
            "POST /auth/register",
            "POST /auth/service-token",
            "POST /challenges",
            "POST /challenges/{id}/accept",
            "POST /challenges/{id}/cancel",
            "POST /challenges/{id}/decline",
            "POST /contact",
            "POST /decks",
            "POST /decks/{id}/defense",
            "POST /friends/requests",
            "POST /friends/requests/{id}/accept",
            "POST /friends/requests/{id}/cancel",
            "POST /friends/requests/{id}/decline",
            "POST /matches/{seriesId}/seen",
            "POST /matchmaking",
            "POST /packs/buy",
            "POST /packs/open",
            "POST /packs/{packId}/open",
            "POST /ranked",
            "POST /rooms",
            "POST /rooms/{code}/cancel",
            "POST /rooms/{code}/join",
            "POST /trades",
            "POST /trades/{id}/accept",
            "POST /trades/{id}/cancel",
            "POST /trades/{id}/decline",
            "POST /v1/simulate",
            "PUT /admin/admins/{id}/password",
            "PUT /admin/catalogue/drafts/{id}/cards/{code}",
            "PUT /admin/catalogue/drafts/{id}/pack-types/{code}",
            "PUT /admin/catalogue/drafts/{id}/sets/{code}",
            "PUT /admin/catalogue/drafts/{id}/texts/{kind}/{code}/{locale}",
            "PUT /admin/catalogue/pack-types/{code}",
            "PUT /admin/catalogue/sets/{code}",
            "PUT /admin/catalogue/sets/{code}/cards/{cardCode}",
            "PUT /admin/catalogue/texts/{kind}/{code}/{locale}",
            "PUT /admin/contact/{id}/status",
            "PUT /admin/news/{id}",
            "PUT /admin/users/{id}/status",
            "PUT /blocks/{username}",
            "PUT /decks/{id}",
            "PUT /me/email",
            "PUT /me/password",
            "PUT /me/profile",
            "PUT /me/settings");

    private JsonNode spec() throws Exception {
        Reply r = call("GET", "/api-docs", null, null);
        assertEquals(200, r.status());
        return r.body();
    }

    private static List<String> operations(JsonNode spec) {
        TreeSet<String> out = new TreeSet<>();
        for (String path : spec.get("paths").propertyNames()) {
            for (String method : spec.get("paths").get(path).propertyNames()) {
                out.add(method.toUpperCase() + " " + path);
            }
        }
        return new ArrayList<>(out);
    }

    @Test
    void theEndpointsAreTheOnesThatAreListed() throws Exception {
        assertEquals(EXPECTED, operations(spec()));
    }

    /** The operations that return card text take the language of the caller. */
    @Test
    void everyOperationThatReturnsCardTextTakesAcceptLanguage() throws Exception {
        JsonNode paths = spec().get("paths");
        for (String op : List.of("get /collection", "get /packs", "post /packs/open", "get /decks/{id}", "post /decks",
                "put /decks/{id}", "post /decks/{id}/defense",
                "get /friends/{username}/collection", "post /trades", "get /trades", "get /trades/{id}",
                "post /trades/{id}/accept", "post /trades/{id}/decline", "post /trades/{id}/cancel")) {
            String[] parts = op.split(" ");
            boolean found = false;
            for (JsonNode p : paths.get(parts[1]).get(parts[0]).get("parameters")) {
                found |= p.get("in").asString().equals("header") && p.get("name").asString().equals("Accept-Language");
            }
            assertTrue(found, op + " takes the Accept-Language header");
        }
    }

    /** What a card carries, as the frontend reads it. */
    @Test
    void aCardCarriesItsTextAndItsSets() throws Exception {
        JsonNode schemas = spec().get("components").get("schemas");
        for (String card : List.of("CollectionCardResponse", "DeckCardResponse")) {
            for (String field : List.of("name", "flavour", "textLocale", "sets", "abilities", "cardCode")) {
                assertTrue(schemas.get(card).get("properties").has(field), card + " has " + field);
            }
        }
        assertTrue(schemas.get("PackTypeResponse").get("properties").has("set"), "a pack type names its set");
        assertTrue(schemas.get("SetRef").get("properties").has("code") && schemas.get("SetRef").get("properties").has("name"));
    }
}
