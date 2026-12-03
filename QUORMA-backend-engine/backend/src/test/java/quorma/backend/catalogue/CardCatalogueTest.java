package quorma.backend.catalogue;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import quorma.backend.catalogue.publish.CatalogueBootstrap;
import quorma.backend.support.ApiTest;
import quorma.backend.support.BaseSet;
import tools.jackson.databind.JsonNode;

/** The public catalogue: open to everyone, the released cards only. */
class CardCatalogueTest extends ApiTest {

    private static final String CREATURE = "BASE-RES-7-SPI-SPE";

    @Autowired
    CatalogueBootstrap bootstrap;

    @BeforeEach
    void setUp() {
        bootstrap.bootstrap(BaseSet.SETS_DIR);
    }

    private JsonNode find(JsonNode catalogue, String code) {
        for (JsonNode c : catalogue.get("cards")) {
            if (c.get("cardCode").asString().equals(code)) {
                return c;
            }
        }
        return null;
    }

    @Test
    void everyoneSeesTheReleasedCardsWithTheirResolvedAbilities() throws Exception {
        Reply r = call("GET", "/cards", null, null);
        assertEquals(200, r.status());
        assertEquals(150, r.body().get("cards").size());
        JsonNode card = find(r.body(), CREATURE);
        assertEquals("CREATURE", card.get("kind").asString());
        assertEquals("TIER_2", card.get("tier").asString());
        assertEquals("it", card.get("textLocale").asString());
        assertEquals("BASE", card.get("sets").get(0).get("code").asString());
        assertTrue(card.get("abilities").size() > 0);
        assertEquals("keyword", card.get("abilities").get(0).get("kind").asString());
        for (JsonNode c : r.body().get("cards")) {
            assertEquals(c.get("kind").asString().equals("CREATURE"), !c.get("tier").isNull(), c.get("cardCode").asString());
        }
    }

    @Test
    void aCardOfADraftSetIsNotInTheCatalogue() throws Exception {
        jdbc.update("update card_sets set status = 'BOZZA' where code = 'BASE'");
        Reply r = call("GET", "/cards", null, null);
        assertEquals(200, r.status());
        assertEquals(0, r.body().get("cards").size(), "a set in draft shows nothing, not even its cards' names");
        assertFalse(r.body().toString().contains("BASE-"));
    }

    @Test
    void aPageOnTheWebAppOriginMayRevalidateWithTheEtag() throws Exception {
        Reply preflight = call("OPTIONS", "/cards", null, null, Map.of("Origin", "http://localhost:5173",
                "Access-Control-Request-Method", "GET", "Access-Control-Request-Headers", "if-none-match,accept-language"));
        assertEquals(200, preflight.status(), "If-None-Match is an allowed header for the web app");
    }

    @Test
    void theEtagIsTheRevisionAndAnswers304() throws Exception {
        Reply first = call("GET", "/cards", null, null);
        String etag = "\"" + first.body().get("revision").asString() + "\"";
        Reply again = call("GET", "/cards", null, null, Map.of("If-None-Match", etag));
        assertEquals(304, again.status());
        assertNull(again.body().get("cards"));
    }
}
