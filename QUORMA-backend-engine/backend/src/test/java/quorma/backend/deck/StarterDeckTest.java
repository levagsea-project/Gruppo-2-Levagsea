package quorma.backend.deck;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import quorma.backend.auth.AuthService;
import quorma.backend.auth.LoginRequest;
import quorma.backend.auth.RegisterRequest;
import quorma.backend.catalogue.Card;
import quorma.backend.catalogue.CardKind;
import quorma.backend.catalogue.CardRepository;
import quorma.backend.catalogue.Faction;
import quorma.backend.catalogue.publish.CatalogueBootstrap;
import quorma.backend.support.BaseSet;
import quorma.backend.support.IntegrationTest;
import quorma.backend.user.Role;
import quorma.backend.user.User;
import quorma.backend.user.UserRepository;

/**
 * Every player starts with two pre-made decks, one per faction, owned as STARTER cards and set as the defense decks, so
 * a new player can play at once. A catalogue that is not ready never stops anyone from registering.
 */
class StarterDeckTest extends IntegrationTest {

    @Autowired
    CatalogueBootstrap bootstrap;
    @Autowired
    AuthService auth;
    @Autowired
    UserRepository users;
    @Autowired
    DeckService deckService;
    @Autowired
    DeckEligibility eligibility;
    @Autowired
    DeckRepository decks;
    @Autowired
    PasswordEncoder encoder;
    @Autowired
    CardRepository cards;

    private UUID register(String name) {
        auth.register(new RegisterRequest(name, name + "@quorma.local", "password123"));
        return users.findByUsernameIgnoreCase(name).orElseThrow().getId();
    }

    private int kindCount(UUID deckId, String kind) {
        return jdbc.queryForObject("select count(*) from deck_cards dc join cards c on c.id = dc.card_id "
                + "where dc.deck_id = ? and c.kind = ?", Integer.class, deckId, kind);
    }

    private int rankCount(UUID deckId, String condition) {
        return jdbc.queryForObject("select count(*) from deck_cards dc join cards c on c.id = dc.card_id "
                + "where dc.deck_id = ? and c.kind = 'CREATURE' and " + condition, Integer.class, deckId);
    }

    @Test
    void aNewPlayerGetsADefenseDeckForEachFactionFromTheBaseSet() {
        bootstrap.bootstrap(BaseSet.SETS_DIR);
        UUID player = register("giocatore");

        List<Deck> mine = decks.findByOwnerIdOrderByUpdatedAtDesc(player);
        assertEquals(2, mine.size());
        assertTrue(mine.stream().allMatch(d -> d.isDefense() && !d.isOutdated()));
        assertEquals(2, mine.stream().map(Deck::getFaction).distinct().count());
        assertTrue(eligibility.status(player).canPlay(), "a new player can play at once");
        assertEquals(64, jdbc.queryForObject("select count(*) from card_instances where owner_id = ? and origin_type = 'STARTER'", Integer.class, player));
        assertEquals(64, jdbc.queryForObject("select count(*) from card_ownership_history h join card_instances i on i.id = h.card_instance_id "
                + "where i.owner_id = ? and h.reason = 'STARTER' and h.from_user_id is null and h.to_user_id = ?", Integer.class, player, player));

        for (Deck d : mine) {
            assertEquals(32, jdbc.queryForObject("select count(*) from deck_cards where deck_id = ?", Integer.class, d.getId()));
            UUID active = jdbc.queryForObject("select snapshot_id from active_snapshots where faction = ?", UUID.class, d.getFaction());
            assertEquals(active, d.getSnapshotId());
            boolean res = d.getFaction().equals("RESISTENZA_UMANA");
            int creatures = kindCount(d.getId(), "CREATURE");
            assertTrue(creatures >= (res ? 20 : 24) && creatures <= (res ? 23 : 27), "within the faction's deck rules: " + creatures);
            assertEquals(1, rankCount(d.getId(), "c.rank = 1"), "one Ace");
            int faces = rankCount(d.getId(), "c.rank between 11 and 13");
            assertTrue(faces == 3 || faces == 4, "three or four face cards: " + faces);
            int maxSuit = jdbc.queryForObject("select coalesce(max(n), 0) from (select count(*) n from deck_cards dc join cards c on c.id = dc.card_id "
                    + "where dc.deck_id = ? and c.kind = 'CREATURE' group by c.suit) s", Integer.class, d.getId());
            assertTrue(maxSuit <= creatures * 400 / 1000, "no suit above 40% of the creatures: " + maxSuit + " of " + creatures);
        }
        assertEquals("Iniziale Resistenza", mine.stream().filter(d -> d.getFaction().equals("RESISTENZA_UMANA"))
                .findFirst().orElseThrow().getName());
    }

    @Test
    void theDeckDependsOnThePlayerAndNeverChangesForThem() {
        bootstrap.bootstrap(BaseSet.SETS_DIR);
        UUID a = register("primo");
        UUID b = register("secondo");
        String sql = "select string_agg(c.card_code, ',' order by c.card_code) from deck_cards dc join cards c on c.id = dc.card_id "
                + "join decks d on d.id = dc.deck_id where d.owner_id = ? and d.faction = ?";
        assertNotEquals(jdbc.queryForObject(sql, String.class, a, "RESISTENZA_UMANA"), jdbc.queryForObject(sql, String.class, b, "RESISTENZA_UMANA"),
                "two players draw different decks");

        // the same seed draws the same deck, and every draw of many players keeps the shape
        for (Faction faction : Faction.values()) {
            List<Card> pool = cards.findAll().stream().filter(c -> c.getFaction().equals(faction.name())).toList();
            UUID someone = UUID.randomUUID();
            assertEquals(codes(StarterDeckService.choose(faction, pool, StarterDeckService.seed(someone, faction))),
                    codes(StarterDeckService.choose(faction, new ArrayList<>(pool).reversed(), StarterDeckService.seed(someone, faction))),
                    "the draw does not depend on the order of the pool");
            for (int i = 0; i < 500; i++) {
                List<Card> deck = StarterDeckService.choose(faction, pool, StarterDeckService.seed(UUID.randomUUID(), faction));
                assertNotNull(deck);
                assertEquals(32, deck.size());
                assertEquals(32, deck.stream().map(Card::getDeckSlot).distinct().count(), "one card per slot");
                long creatures = deck.stream().filter(c -> c.getKind() == CardKind.CREATURE).count();
                assertTrue(creatures >= DeckValidator.minCreatures(faction) && creatures <= DeckValidator.minCreatures(faction) + 3);
                assertEquals(1, deck.stream().filter(c -> c.getRank() != null && c.getRank() == 1).count());
            }
        }
    }

    private static List<String> codes(List<Card> deck) {
        return deck.stream().map(Card::getCardCode).sorted().toList();
    }

    @Test
    void registeringBeforeTheCatalogueExistsStillWorksAndTheDecksComeAtLogin() {
        UUID player = register("giocatore");
        assertNotNull(player, "the registration did not fail");
        assertEquals(0, decks.findByOwnerIdOrderByUpdatedAtDesc(player).size());
        assertFalse(eligibility.status(player).canPlay());

        bootstrap.bootstrap(BaseSet.SETS_DIR);
        auth.login(new LoginRequest("giocatore", "password123"));

        assertEquals(2, decks.findByOwnerIdOrderByUpdatedAtDesc(player).size());
        assertTrue(eligibility.status(player).canPlay());

        auth.login(new LoginRequest("giocatore", "password123"));
        assertEquals(2, decks.findByOwnerIdOrderByUpdatedAtDesc(player).size(), "a second login adds nothing");
        assertEquals(64, jdbc.queryForObject("select count(*) from card_instances where owner_id = ?", Integer.class, player));
    }

    @Test
    void aFactionThePlayerAlreadyHasADeckOfIsLeftAlone() {
        bootstrap.bootstrap(BaseSet.SETS_DIR);
        UUID player = register("giocatore");
        UUID res = decks.findByOwnerIdOrderByUpdatedAtDesc(player).stream().filter(d -> d.getFaction().equals("RESISTENZA_UMANA"))
                .findFirst().orElseThrow().getId();
        jdbc.update("update decks set is_defense = false where id = ?", res); // defense is only a flag: the deck stays
        auth.login(new LoginRequest("giocatore", "password123"));
        assertEquals(2, decks.findByOwnerIdOrderByUpdatedAtDesc(player).size());
    }

    @Test
    void anAdminDoesNotGetStarterDecks() {
        bootstrap.bootstrap(BaseSet.SETS_DIR);
        users.save(new User("amministratore", "a@quorma.local", encoder.encode("password123"), Role.ADMIN, 0, "amministratore", "atona"));
        auth.login(new LoginRequest("amministratore", "password123"));
        assertEquals(0, count("decks"));
        assertEquals(0, count("card_instances"));
    }

    @Test
    void theStarterDecksAreLegalDecksLikeAnyOther() {
        bootstrap.bootstrap(BaseSet.SETS_DIR);
        UUID player = register("giocatore");
        for (Deck d : decks.findByOwnerIdOrderByUpdatedAtDesc(player)) {
            // saved again as it is, the deck passes the same validation (the starter deck went through it when it was made)
            List<UUID> instanceIds = jdbc.queryForList("select card_instance_id from deck_cards where deck_id = ?", UUID.class, d.getId());
            deckService.update(player, d.getId(), new DeckUpdateRequest("Rinominato " + d.getFaction(), d.getSnapshotId(), instanceIds));
        }
        assertEquals(2, decks.findByOwnerIdOrderByUpdatedAtDesc(player).stream().filter(d -> d.getName().startsWith("Rinominato ")).count());
    }
}
