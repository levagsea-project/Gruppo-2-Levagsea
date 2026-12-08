package quorma.backend.friend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import quorma.backend.catalogue.publish.CatalogueBootstrap;
import quorma.backend.support.ApiTest;
import quorma.backend.support.BaseSet;
import tools.jackson.databind.JsonNode;

/** Friends, requests, search, blocks and the trades between friends, over HTTP with the real security and database. */
class FriendFlowTest extends ApiTest {

    @Autowired
    CatalogueBootstrap bootstrap;

    private String anna;
    private String bruno;

    @BeforeEach
    void players() throws Exception {
        bootstrap.bootstrap(BaseSet.SETS_DIR);
        anna = register("anna_rossi");
        bruno = register("bruno_verdi");
    }

    private String register(String name) throws Exception {
        Reply r = call("POST", "/auth/register", null,
                "{\"username\": \"" + name + "\", \"email\": \"" + name + "@quorma.it\", \"password\": \"password123\"}");
        assertTrue(r.status() == 200 || r.status() == 201, r.status() + " " + r.body());
        return r.body().get("token").asString();
    }

    private Reply invite(String token, String username) throws Exception {
        return call("POST", "/friends/requests", token, "{\"username\": \"" + username + "\"}");
    }

    private void befriend() throws Exception {
        Reply sent = invite(anna, "bruno_verdi");
        assertEquals(201, sent.status(), sent.body().toString());
        assertEquals(200, call("POST", "/friends/requests/" + sent.body().get("id").asString() + "/accept", bruno, null).status());
    }

    /** Opens a pack and returns one of its cards: the starter cards are all in the defense decks. */
    private String freeCard(String token) throws Exception {
        Reply pack = call("POST", "/packs/open", token, "{\"packType\": \"standard\", \"faction\": \"RESISTENZA_UMANA\"}",
                Map.of("Idempotency-Key", UUID.randomUUID().toString()));
        assertEquals(200, pack.status() == 201 ? 200 : pack.status(), pack.body().toString());
        return pack.body().get("cards").get(0).get("cardInstanceId").asString();
    }

    private Reply propose(String token, String recipient, String offer, String request) throws Exception {
        return call("POST", "/trades", token, "{\"recipientUsername\": \"" + recipient + "\", \"offer\": [\"" + offer
                + "\"], \"request\": [\"" + request + "\"]}");
    }

    private static boolean holds(JsonNode collection, String instanceId) {
        for (JsonNode c : collection.get("cards")) {
            if (c.get("cardInstanceId").asString().equals(instanceId)) {
                return true;
            }
        }
        return false;
    }

    @Test
    void aRequestBecomesAFriendshipAndTheListsSayIt() throws Exception {
        Reply sent = invite(anna, "BRUNO_VERDI");
        assertEquals(201, sent.status(), sent.body().toString());
        assertEquals("friend.request_pending", invite(anna, "bruno_verdi").code());
        assertEquals("anna_rossi", call("GET", "/friends/requests", bruno, null).body().get("received").get(0).get("username").asString());
        assertEquals("REQUEST_SENT", call("GET", "/users/search?q=bru", anna, null).body().get(0).get("relation").asString());

        String id = sent.body().get("id").asString();
        assertEquals(404, call("POST", "/friends/requests/" + id + "/accept", anna, null).status(), "only the recipient accepts");
        assertEquals(200, call("POST", "/friends/requests/" + id + "/accept", bruno, null).status());
        assertEquals("friend.request_not_pending", call("POST", "/friends/requests/" + id + "/accept", bruno, null).code());

        assertEquals("bruno_verdi", call("GET", "/friends", anna, null).body().get(0).get("username").asString());
        assertEquals("anna_rossi", call("GET", "/friends", bruno, null).body().get(0).get("username").asString());
        assertEquals("friend.already_friends", invite(bruno, "anna_rossi").code());
    }

    @Test
    void twoRequestsThatCrossMakeAFriendshipAtOnce() throws Exception {
        assertEquals(201, invite(anna, "bruno_verdi").status());
        Reply back = invite(bruno, "anna_rossi");
        assertEquals(200, back.status(), back.body().toString());
        assertEquals("anna_rossi", back.body().get("friend").get("username").asString());
        assertEquals(1, count("friendship"));
    }

    @Test
    void theSearchNeedsThreeCharactersAndTreatsWildcardsAsText() throws Exception {
        assertEquals("search.too_short", call("GET", "/users/search?q=br", anna, null).code());
        assertEquals("search.too_short", call("GET", "/users/search", anna, null).code());
        assertEquals(0, call("GET", "/users/search?q=%25%25%25", anna, null).body().size());
    }

    @Test
    void tradesAreOnlyBetweenFriendsAndSwapTheCards() throws Exception {
        String mine = freeCard(anna);
        String theirs = freeCard(bruno);
        assertEquals("trade.not_friends", propose(anna, "bruno_verdi", mine, theirs).code());
        assertEquals("friend.not_found", call("GET", "/friends/bruno_verdi/collection", anna, null).code());

        befriend();
        Reply collection = call("GET", "/friends/bruno_verdi/collection", anna, null);
        assertEquals(200, collection.status(), collection.body().toString());
        assertTrue(holds(collection.body(), theirs));
        int locked = jdbc.queryForObject("select count(distinct dc.card_instance_id) from deck_cards dc join decks d on d.id = dc.deck_id "
                + "join users u on u.id = d.owner_id where d.is_defense and u.username = 'bruno_verdi'", Integer.class);
        int owned = call("GET", "/collection", bruno, null).body().get("cards").size();
        assertEquals(owned - locked, collection.body().get("cards").size(), "defense deck cards are not offered");

        Reply trade = propose(anna, "bruno_verdi", mine, theirs);
        assertEquals(201, trade.status(), trade.body().toString());
        Reply accepted = call("POST", "/trades/" + trade.body().get("id").asString() + "/accept", bruno, null);
        assertEquals(200, accepted.status(), accepted.body().toString());
        assertTrue(holds(call("GET", "/collection", anna, null).body(), theirs));
        assertTrue(holds(call("GET", "/collection", bruno, null).body(), mine));
    }

    /** A deck of Bruno that is not a defense deck, holding the given card in place of one of the starter cards. */
    private String spareDeckWith(String instanceId) {
        UUID spare = UUID.randomUUID();
        jdbc.update("insert into decks (id, owner_id, name, faction, snapshot_id, is_defense, outdated) "
                + "select ?, owner_id, 'Riserva', faction, snapshot_id, false, false from decks "
                + "where is_defense and faction = 'RESISTENZA_UMANA' and owner_id = (select owner_id from card_instances where id = ?::uuid)",
                spare, instanceId);
        jdbc.update("insert into deck_cards (deck_id, card_instance_id, owner_id, card_id, faction, snapshot_id, deck_slot) "
                + "select d.id, i.id, i.owner_id, c.id, c.faction, d.snapshot_id, c.deck_slot from decks d, card_instances i "
                + "join cards c on c.id = i.card_id where d.id = ? and i.id = ?::uuid", spare, instanceId);
        return spare.toString();
    }

    @Test
    void aCardThatJoinedADefenseDeckAfterTheProposalIsNotTraded() throws Exception {
        befriend();
        String theirs = freeCard(bruno);
        Reply trade = propose(anna, "bruno_verdi", freeCard(anna), theirs);
        String spare = spareDeckWith(theirs);
        jdbc.update("update decks set is_defense = false where faction = 'RESISTENZA_UMANA' and owner_id = "
                + "(select owner_id from decks where id = ?::uuid)", spare);
        jdbc.update("update decks set is_defense = true where id = ?::uuid", spare);

        String path = "/trades/" + trade.body().get("id").asString();
        Reply accepted = call("POST", path + "/accept", bruno, null);
        assertEquals("trade.card_in_defense_deck", accepted.code(), accepted.body().toString());
        assertEquals("CANCELLED", call("GET", path, bruno, null).body().get("status").asString());
        assertTrue(holds(call("GET", "/collection", bruno, null).body(), theirs));
    }

    @Test
    void aDeckThatLostACardIsReportedAndCannotBecomeTheDefenseDeck() throws Exception {
        befriend();
        String theirs = freeCard(bruno);
        String spare = spareDeckWith(theirs);
        Reply trade = propose(anna, "bruno_verdi", freeCard(anna), theirs);
        assertEquals(200, call("POST", "/trades/" + trade.body().get("id").asString() + "/accept", bruno, null).status());

        JsonNode status = call("GET", "/decks/play-status", bruno, null).body();
        assertTrue(status.get("canPlay").asBoolean(), "the defense decks are whole");
        assertEquals(spare, status.get("incompleteDecks").get(0).get("id").asString());
        assertEquals(0, status.get("incompleteDecks").get(0).get("cardCount").asInt());
        assertEquals("deck.incomplete", call("POST", "/decks/" + spare + "/defense", bruno, null).code());
    }

    @Test
    void concurrentAcceptsMakeOneTradeAndRefuseTheOthers() throws Exception {
        befriend();
        Reply trade = propose(anna, "bruno_verdi", freeCard(anna), freeCard(bruno));
        String path = "/trades/" + trade.body().get("id").asString() + "/accept";

        List<Reply> replies = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(6)) {
            List<Callable<Reply>> accepts = Collections.nCopies(6, () -> call("POST", path, bruno, null));
            for (Future<Reply> f : pool.invokeAll(accepts)) {
                replies.add(f.get());
            }
        }
        assertEquals(1, replies.stream().filter(r -> r.status() == 200).count(), replies.toString());
        assertEquals(5, replies.stream().filter(r -> r.status() == 409 && "trade.not_pending".equals(r.code())).count(),
                replies.toString());
        assertEquals(2, jdbc.queryForObject("select count(*) from card_ownership_history where reason = 'TRADE'", Integer.class));
    }

    @Test
    void theCardsOfATradeFollowTheLanguageAsked() throws Exception {
        befriend();
        String mine = freeCard(anna);
        Reply trade = propose(anna, "bruno_verdi", mine, freeCard(bruno));
        // German, a language the set files do not have (they carry Italian and English since 2026-12-07)
        jdbc.update("insert into card_texts (card_id, locale, name, flavour) "
                + "select card_id, 'de', 'Deutscher Name', null from card_instances where id = ?::uuid", mine);
        Reply german = call("GET", "/trades/" + trade.body().get("id").asString(), anna, null, Map.of("Accept-Language", "de"));
        assertEquals("Deutscher Name", german.body().get("offer").get(0).get("name").asString(), german.body().toString());
        assertEquals("de", german.body().get("offer").get(0).get("textLocale").asString());
    }

    @Test
    void starterCardsAreNeverTradedEvenOutOfTheDefenseDeck() throws Exception {
        befriend();
        // a starter card of Bruno's that no defense deck holds any more
        String starter = jdbc.queryForObject("select i.id::text from card_instances i join users u on u.id = i.owner_id "
                + "where u.username = 'bruno_verdi' and i.origin_type = 'STARTER' limit 1", String.class);
        jdbc.update("delete from deck_cards where card_instance_id = ?::uuid", starter);
        assertFalse(holds(call("GET", "/friends/bruno_verdi/collection", anna, null).body(), starter), "a starter card is not offered");

        String mine = freeCard(anna); // a new player can afford one pack
        Reply refused = propose(anna, "bruno_verdi", mine, starter);
        assertEquals(409, refused.status());
        assertEquals("trade.card_starter", refused.code());

        // a proposal made before the block is cancelled at accept
        Reply trade = propose(anna, "bruno_verdi", mine, freeCard(bruno));
        assertEquals(201, trade.status(), trade.body().toString());
        jdbc.update("insert into trade_items (trade_id, card_instance_id, side) values (?::uuid, ?::uuid, 'REQUEST')",
                trade.body().get("id").asString(), starter);
        Reply accepted = call("POST", "/trades/" + trade.body().get("id").asString() + "/accept", bruno, null);
        assertEquals("trade.card_starter", accepted.code(), accepted.body().toString());
        assertEquals("CANCELLED", call("GET", "/trades/" + trade.body().get("id").asString(), bruno, null).body().get("status").asString());
    }

    @Test
    void removingAFriendCancelsThePendingTrades() throws Exception {
        befriend();
        Reply trade = propose(anna, "bruno_verdi", freeCard(anna), freeCard(bruno));
        assertEquals(201, trade.status(), trade.body().toString());

        assertEquals(204, call("DELETE", "/friends/bruno_verdi", anna, null).status());
        assertEquals("CANCELLED", call("GET", "/trades/" + trade.body().get("id").asString(), bruno, null)
                .body().get("status").asString());
    }

    @Test
    void aBlockEndsTheFriendshipAndStaysInvisible() throws Exception {
        befriend();
        assertEquals(204, call("PUT", "/blocks/anna_rossi", bruno, null).status());
        assertEquals(204, call("PUT", "/blocks/anna_rossi", bruno, null).status());

        assertEquals(0, call("GET", "/friends", anna, null).body().size());
        assertEquals(0, call("GET", "/users/search?q=bruno", anna, null).body().size());
        assertEquals("user.not_found", invite(anna, "bruno_verdi").code());
        assertEquals("friend.blocked", invite(bruno, "anna_rossi").code());
        assertEquals("anna_rossi", call("GET", "/blocks", bruno, null).body().get(0).get("username").asString());

        assertEquals(204, call("DELETE", "/blocks/anna_rossi", bruno, null).status());
        assertEquals(201, invite(anna, "bruno_verdi").status());
    }

    @Test
    void theseEndpointsAreForPlayersWhoAreLoggedIn() throws Exception {
        assertEquals(401, call("GET", "/friends", null, null).status());
        jdbc.update("update users set role = 'ADMIN', credits = 0 where username = 'anna_rossi'");
        String admin = call("POST", "/auth/login", null, "{\"username\": \"anna_rossi\", \"password\": \"password123\"}")
                .body().get("token").asString();
        for (String path : new String[] {"/friends", "/blocks", "/trades"}) {
            assertEquals(403, call("GET", path, admin, null).status(), path);
        }
    }
}
