package quorma.backend.deck;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.SplittableRandom;
import java.util.UUID;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;
import quorma.backend.catalogue.ActiveSnapshotService;
import quorma.backend.catalogue.Card;
import quorma.backend.catalogue.CardDefinition;
import quorma.backend.catalogue.CardDefinitionRepository;
import quorma.backend.catalogue.CardKind;
import quorma.backend.catalogue.CardRepository;
import quorma.backend.catalogue.CardSet;
import quorma.backend.catalogue.CardSetCard;
import quorma.backend.catalogue.CardSetCardRepository;
import quorma.backend.catalogue.CardSetRepository;
import quorma.backend.catalogue.Faction;
import quorma.backend.catalogue.publish.CatalogueProperties;
import quorma.backend.collection.CardInstance;
import quorma.backend.collection.CardInstanceRepository;
import quorma.backend.collection.CardOrigin;
import quorma.backend.collection.CardOwnershipHistory;
import quorma.backend.collection.CardOwnershipHistoryRepository;
import quorma.backend.collection.OwnershipReason;

/**
 * Every player starts with two pre-made decks, one per faction, owned through {@code card_instances} (origin
 * {@code STARTER}) and set as the defense decks, so a new player can play at once (a player must have a legal defense
 * deck for both factions to play). Starter cards can never be traded ({@code trade.card_starter}), so a new account is
 * not a free source of cards.
 *
 * <p>The cards come from the starter set ({@code catalogue.starter.set}, the base set) as it is in the active snapshot of
 * the faction, drawn by {@link #choose} with the player's id as the seed: every player gets a different deck, and the
 * same player always gets the same one. The shape is fixed: one Ace, three or four face
 * cards, then Tier 2 and Tier 1 creatures in a 1:2 ratio; the number of spells and equipment is drawn within what the
 * faction's deck rules allow, and no suit holds more than 40% of the creatures, so no deck leans on one suit's synergies.
 * The deck is saved through {@link DeckService}, so {@link DeckValidator} checks it like any deck: a starter deck that
 * breaks a rule is refused, never saved.
 *
 * <p>Each faction is provisioned in its own transaction, separate from the caller's, and a failure is logged and never
 * propagates: a catalogue that is empty, or a starter set too small for a deck, must not stop a player from
 * registering or logging in. A faction the player already has a deck of is left alone, so this is safe to call again
 * (at login it also covers players who registered before the catalogue existed).
 */
@Service
public class StarterDeckService {

    private static final Logger LOG = LoggerFactory.getLogger(StarterDeckService.class);

    /** The most creatures of one suit, as a share of the deck's creatures (per mille). */
    static final int SUIT_CAP_PERMILLE = 400;

    private final CatalogueProperties props;
    private final CardSetRepository sets;
    private final CardSetCardRepository links;
    private final CardRepository cards;
    private final CardDefinitionRepository definitions;
    private final ActiveSnapshotService activeSnapshots;
    private final CardInstanceRepository instances;
    private final CardOwnershipHistoryRepository history;
    private final DeckRepository decks;
    private final DeckService deckService;
    private final TransactionTemplate tx;

    public StarterDeckService(CatalogueProperties props, CardSetRepository sets, CardSetCardRepository links,
                              CardRepository cards, CardDefinitionRepository definitions,
                              ActiveSnapshotService activeSnapshots, CardInstanceRepository instances,
                              CardOwnershipHistoryRepository history, DeckRepository decks, DeckService deckService,
                              PlatformTransactionManager txManager) {
        this.props = props;
        this.sets = sets;
        this.links = links;
        this.cards = cards;
        this.definitions = definitions;
        this.activeSnapshots = activeSnapshots;
        this.instances = instances;
        this.history = history;
        this.decks = decks;
        this.deckService = deckService;
        this.tx = new TransactionTemplate(txManager);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** Gives the player a starter deck for each faction they have no deck of; failures are logged, never thrown. */
    public void provisionQuietly(UUID userId) {
        // read in a transaction of its own too: this may run right after the registration committed
        Set<String> have = tx.execute(status -> decks.findByOwnerIdOrderByUpdatedAtDesc(userId).stream()
                .map(Deck::getFaction).collect(Collectors.toSet()));
        for (Faction faction : Faction.values()) {
            if (have.contains(faction.name())) {
                continue;
            }
            try {
                tx.executeWithoutResult(status -> provision(userId, faction));
            } catch (RuntimeException e) {
                LOG.warn("no starter deck for user {} in {}: {}", userId, faction, e.getMessage(), e);
            }
        }
    }

    /**
     * Builds, owns, saves and sets as defense the starter deck of one faction, in the caller's transaction.
     *
     * @return the deck, or null if the starter set cannot make one (it is logged)
     */
    UUID provision(UUID userId, Faction faction) {
        CardSet set = sets.findByCode(props.starter().set()).orElse(null);
        UUID snapshotId = activeSnapshots.activeId(faction.name()).orElse(null);
        if (set == null || snapshotId == null) {
            LOG.warn("no starter deck in {}: the starter set {} or the catalogue is not there yet", faction, props.starter().set());
            return null;
        }
        Set<UUID> inSet = links.findBySetId(set.getId()).stream().map(CardSetCard::getCardId).collect(Collectors.toSet());
        Set<UUID> inSnapshot = definitions.findBySnapshotId(snapshotId).stream().map(CardDefinition::getCardId)
                .collect(Collectors.toSet());
        List<Card> pool = cards.findAllById(inSet.stream().filter(inSnapshot::contains).toList()).stream()
                .filter(c -> c.getFaction().equals(faction.name())).toList();

        List<Card> chosen = choose(faction, pool, seed(userId, faction));
        if (chosen == null) {
            LOG.warn("no starter deck in {}: the starter set {} has too few cards of the faction for a legal deck", faction,
                    set.getCode());
            return null;
        }

        Instant now = Instant.now();
        List<CardInstance> owned = instances.saveAll(chosen.stream()
                .map(c -> new CardInstance(userId, c.getId(), CardOrigin.STARTER, null, now)).toList());
        history.saveAll(owned.stream()
                .map(i -> new CardOwnershipHistory(i.getId(), null, userId, OwnershipReason.STARTER, null)).toList());
        instances.flush();

        // saved like any deck: DeckValidator refuses it if the selection ever breaks a rule
        DeckResponse deck = deckService.create(userId, new DeckRequest(deckName(faction), faction.name(), snapshotId,
                owned.stream().map(CardInstance::getId).toList()));
        deckService.setDefense(userId, deck.id());
        return deck.id();
    }

    /** The seed of a player's deck of one faction: the same player and faction always draw the same deck. */
    static long seed(UUID userId, Faction faction) {
        return userId.getMostSignificantBits() ^ Long.rotateLeft(userId.getLeastSignificantBits(), 17) ^ (faction.ordinal() + 1L) * 0x9E3779B97F4A7C15L;
    }

    /**
     * Draws a starter deck from the pool: the number of spells and equipment within the faction's deck rules, one Ace,
     * three or four face cards (J, Q, K), then Tier 2 (7-10) and Tier 1 (2-6) creatures in a 1:2 ratio, one
     * creature per suit and rank and no suit above {@link #SUIT_CAP_PERMILLE} of the creatures. A tier with too few cards
     * leaves its places to the next one down. Null if the pool cannot make a legal deck.
     */
    static List<Card> choose(Faction faction, List<Card> pool, long seed) {
        SplittableRandom random = new SplittableRandom(seed);
        List<Card> sorted = pool.stream().sorted(Comparator.comparing(Card::getCardCode)).toList(); // the draw must not depend on database order
        List<Card> support = new ArrayList<>(sorted.stream().filter(c -> c.getKind() != CardKind.CREATURE).toList());

        int minCreatures = DeckValidator.minCreatures(faction);
        int maxCreatures = minCreatures + 3;
        int minSupport = Math.max(DeckValidator.DECK_SIZE - maxCreatures, 0);
        int maxSupport = Math.min(DeckValidator.DECK_SIZE - minCreatures, support.size());
        if (maxSupport < minSupport) {
            return null;
        }
        int supportCount = minSupport + random.nextInt(maxSupport - minSupport + 1);
        int creatureCount = DeckValidator.DECK_SIZE - supportCount;
        int suitCap = Math.max(1, creatureCount * SUIT_CAP_PERMILLE / 1000);

        int aces = 1;
        int faces = 3 + random.nextInt(2);
        int rest = creatureCount - aces - faces;
        int tier2 = Math.round(rest / 3f);
        int[] wanted = {aces, faces, tier2, rest - tier2}; // Ace, face cards, Tier 2, Tier 1
        int[][] ranks = {{1}, {11, 12, 13}, {7, 8, 9, 10}, {2, 3, 4, 5, 6}};

        List<Card> chosen = new ArrayList<>();
        Set<String> slots = new HashSet<>();
        Map<String, Integer> perSuit = new HashMap<>();
        int carry = 0;
        for (int tier = 0; tier < wanted.length; tier++) {
            Set<Integer> tierRanks = new HashSet<>();
            for (int r : ranks[tier]) {
                tierRanks.add(r);
            }
            List<Card> candidates = new ArrayList<>(sorted.stream()
                    .filter(c -> c.getKind() == CardKind.CREATURE && c.getRank() != null && tierRanks.contains((int) c.getRank()))
                    .toList());
            int need = wanted[tier] + carry;
            while (need > 0) {
                List<Card> open = candidates.stream()
                        .filter(c -> !slots.contains(c.getDeckSlot()) && perSuit.getOrDefault(c.getSuit(), 0) < suitCap)
                        .toList();
                if (open.isEmpty()) {
                    break;
                }
                Card pick = open.get(random.nextInt(open.size()));
                chosen.add(pick);
                slots.add(pick.getDeckSlot());
                perSuit.merge(pick.getSuit(), 1, Integer::sum);
                need--;
            }
            carry = need; // what this tier could not give goes to the next one down
        }
        if (chosen.size() != creatureCount) {
            return null;
        }
        for (int i = 0; i < supportCount; i++) {
            chosen.add(support.remove(random.nextInt(support.size())));
        }
        return chosen;
    }

    private static String deckName(Faction faction) {
        return faction == Faction.RESISTENZA_UMANA ? "Iniziale Resistenza" : "Iniziale Potenze"; // within DeckRequest.NAME_MAX
    }
}
