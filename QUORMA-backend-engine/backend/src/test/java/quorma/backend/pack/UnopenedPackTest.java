package quorma.backend.pack;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import quorma.backend.auth.JwtService;
import quorma.backend.catalogue.admin.CatalogueAdminService;
import quorma.backend.catalogue.publish.CatalogueBootstrap;
import quorma.backend.support.ApiTest;
import quorma.backend.support.BaseSet;
import quorma.backend.user.Role;
import quorma.backend.user.User;
import quorma.backend.user.UserRepository;
import tools.jackson.databind.JsonNode;

/**
 * A pack bought and kept unopened: the credits go at the purchase, the cards only when the player opens it, once.
 */
class UnopenedPackTest extends ApiTest {

    private static final String RES = "RESISTENZA_UMANA";
    private static final String STANDARD = "{\"packType\": \"standard\", \"faction\": \"" + RES + "\"}";

    @Autowired
    CatalogueBootstrap bootstrap;
    @Autowired
    CatalogueAdminService admin;
    @Autowired
    UserRepository users;
    @Autowired
    JwtService jwt;

    String token;

    @BeforeEach
    void setUp() {
        bootstrap.bootstrap(BaseSet.SETS_DIR);
        token = player("giocatore");
    }

    private String player(String name) {
        return jwt.issue(users.save(new User(name, name + "@quorma.local", "x", Role.PLAYER, 5000, name, "atona")));
    }

    private Reply buy(String token, String body, String key) throws Exception {
        return call("POST", "/packs/buy", token, body, Map.of("Idempotency-Key", key));
    }

    private Reply buy() throws Exception {
        return buy(token, STANDARD, UUID.randomUUID().toString());
    }

    private Reply openPack(String token, String packId) throws Exception {
        return call("POST", "/packs/" + packId + "/open", token, null);
    }

    private int credits() {
        return jdbc.queryForObject("select credits from users where username = 'giocatore'", Integer.class);
    }

    private static Set<String> instanceIds(JsonNode cards) {
        Set<String> ids = new HashSet<>();
        cards.forEach(c -> ids.add(c.get("cardInstanceId").asString()));
        return ids;
    }

    @Test
    void aPackIsPaidWhenBoughtAndItsCardsAreDrawnOnlyWhenOpened() throws Exception {
        int cardsBefore = count("card_instances");
        Reply bought = buy();
        assertEquals(201, bought.status(), bought.body().toString());
        String packId = bought.body().get("packId").asString();
        assertEquals("standard", bought.body().get("packType").asString());
        assertEquals(RES, bought.body().get("faction").asString());
        assertEquals("BASE", bought.body().get("set").get("code").asString());
        assertEquals(6, bought.body().get("size").asInt());
        assertEquals(200, bought.body().get("price").asInt());
        assertEquals(4800, bought.body().get("creditsAfter").asInt());
        assertTrue(bought.body().hasNonNull("purchasedAt"));
        assertEquals(4800, credits());
        assertEquals(cardsBefore, count("card_instances"), "no card before the opening");

        Reply list = call("GET", "/packs/unopened", token, null);
        assertEquals(200, list.status());
        assertEquals(1, list.body().size());
        assertEquals(packId, list.body().get(0).get("packId").asString());

        Reply opened = openPack(token, packId);
        assertEquals(200, opened.status(), opened.body().toString());
        assertEquals(packId, opened.body().get("packId").asString());
        assertEquals(6, opened.body().get("cards").size());
        assertEquals(4800, opened.body().get("creditsAfter").asInt());
        assertEquals(4800, credits(), "opening costs nothing");
        assertEquals(cardsBefore + 6, count("card_instances"));
        assertEquals(0, call("GET", "/packs/unopened", token, null).body().size());

        Reply again = openPack(token, packId);
        assertEquals(200, again.status());
        assertEquals(instanceIds(opened.body().get("cards")), instanceIds(again.body().get("cards")), "the same cards, not new ones");
        assertEquals(cardsBefore + 6, count("card_instances"));
    }

    @Test
    void aRetryOfAPurchaseReturnsTheSamePackAndChargesOnce() throws Exception {
        String key = UUID.randomUUID().toString();
        Reply first = buy(token, STANDARD, key);
        Reply again = buy(token, STANDARD, key);
        assertEquals(201, again.status());
        assertEquals(first.body().get("packId"), again.body().get("packId"));
        assertEquals(4800, credits());
        assertEquals(1, call("GET", "/packs/unopened", token, null).body().size());

        Reply other = buy(token, STANDARD.replace("standard", "advanced"), key);
        assertEquals(422, other.status());
        assertEquals("pack.idempotency_key_reused", other.code());
    }

    @Test
    void theKeyOfABoughtPackOpensItThroughTheOneCallPurchase() throws Exception {
        String key = UUID.randomUUID().toString();
        String packId = buy(token, STANDARD, key).body().get("packId").asString();

        Reply r = call("POST", "/packs/open", token, STANDARD, Map.of("Idempotency-Key", key));
        assertEquals(201, r.status());
        assertEquals(packId, r.body().get("packId").asString());
        assertEquals(6, r.body().get("cards").size());
        assertEquals(4800, credits(), "charged once");
        assertEquals(0, call("GET", "/packs/unopened", token, null).body().size());
    }

    @Test
    void onlyTheBuyerCanOpenAPack() throws Exception {
        String packId = buy().body().get("packId").asString();
        String other = player("altro");

        Reply r = openPack(other, packId);
        assertEquals(404, r.status());
        assertEquals("pack.not_found", r.code());
        assertEquals(0, call("GET", "/packs/unopened", other, null).body().size());
        assertEquals("pack.not_found", openPack(token, UUID.randomUUID().toString()).code());
        assertEquals(1, call("GET", "/packs/unopened", token, null).body().size(), "still unopened");
    }

    @Test
    void aPackKeepsWhatWasPaidForEvenIfTheTypeChangesOrClosesLater() throws Exception {
        String packId = buy().body().get("packId").asString();
        // the type now holds creatures only, and the set is no longer on sale
        admin.putPackType("standard", BaseSet.MAPPER.readTree(
                "{\"set\": \"BASE\", \"price\": 300, \"slots\": {\"TIER_1\": 6}, \"support_slots\": 0, \"featured\": false}"));
        admin.updateSet("BASE", BaseSet.MAPPER.readTree("{\"status\": \"CHIUSA\"}"));

        Reply opened = openPack(token, packId);
        assertEquals(200, opened.status(), opened.body().toString());
        long support = 0;
        for (JsonNode c : opened.body().get("cards")) {
            if (!"CREATURE".equals(c.get("kind").asString())) {
                support++;
            }
        }
        assertEquals(2, support, "the two support cards of the type as it was bought");
        assertEquals(200, opened.body().get("price").asInt());
    }

    @Test
    void aPackTheSetCannotFillNowStaysUnopenedUntilItCan() throws Exception {
        String packId = buy().body().get("packId").asString();
        List<String> support = jdbc.queryForList("select card_code from cards where faction = 'RESISTENZA_UMANA' and kind <> 'CREATURE'", String.class);
        support.forEach(code -> admin.removeCardFromSet("BASE", code));

        Reply r = openPack(token, packId);
        assertEquals(404, r.status());
        assertEquals("pack.no_pool", r.code());
        assertEquals(1, call("GET", "/packs/unopened", token, null).body().size(), "nothing was lost");
        assertEquals(0, count("pack_openings"));

        support.forEach(code -> admin.addCardToSet("BASE", code));
        assertEquals(200, openPack(token, packId).status());
    }

    @Test
    void aPackOpenedTwiceAtTheSameTimeGivesItsCardsOnce() throws Exception {
        String packId = buy().body().get("packId").asString();
        int cardsBefore = count("card_instances");
        ExecutorService pool = Executors.newFixedThreadPool(4);
        try {
            List<Callable<Reply>> tasks = new ArrayList<>();
            for (int i = 0; i < 4; i++) {
                tasks.add(() -> openPack(token, packId));
            }
            Set<Set<String>> results = new HashSet<>();
            for (Future<Reply> f : pool.invokeAll(tasks)) {
                Reply r = f.get();
                assertEquals(200, r.status(), r.body().toString());
                results.add(instanceIds(r.body().get("cards")));
            }
            assertEquals(1, results.size(), "every caller saw the same cards");
        } finally {
            pool.shutdown();
        }
        assertEquals(cardsBefore + 6, count("card_instances"));
        assertEquals(1, count("pack_openings"));
    }
}
