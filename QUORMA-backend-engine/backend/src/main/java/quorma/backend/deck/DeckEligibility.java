package quorma.backend.deck;

import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import quorma.backend.catalogue.Faction;
import quorma.backend.common.ErrorCodes;

/**
 * Which decks a player may use (2026-11-19-decks-migrate-at-login). An outdated deck cannot be selected, and a player must
 * have a legal defense deck for both factions to play: challenge, accept a challenge or matchmaking. The code that
 * starts a challenge or a series calls {@link #requireCanPlay}, and {@link #requireSelectable} for every deck it takes.
 */
@Service
public class DeckEligibility {

    private final DeckRepository decks;
    private final DeckCardRepository deckCards;
    private final DeckMigrator migrator;

    public DeckEligibility(DeckRepository decks, DeckCardRepository deckCards, DeckMigrator migrator) {
        this.decks = decks;
        this.deckCards = deckCards;
        this.migrator = migrator;
    }

    /** An outdated deck, for the message the frontend shows when the home page opens. */
    public record OutdatedDeck(UUID id, String name, String faction, boolean defense) {}

    /** A deck with fewer than {@value DeckValidator#DECK_SIZE} cards: some were traded away. */
    public record IncompleteDeck(UUID id, String name, String faction, boolean defense, int cardCount) {}

    /**
     * @param outdatedDefense factions whose defense deck is outdated
     * @param missingDefense  factions with no defense deck at all
     * @param outdatedDecks   every outdated deck of the player, defense or not
     * @param incompleteDecks every deck of the player that has lost cards, defense or not
     */
    public record PlayStatus(boolean canPlay, List<String> outdatedDefense, List<String> missingDefense,
                             List<OutdatedDeck> outdatedDecks,
                             List<IncompleteDeck> incompleteDecks) {}

    @Transactional(readOnly = true)
    public PlayStatus status(UUID userId) {
        List<Deck> defense = decks.findByOwnerIdAndDefenseTrue(userId);
        List<String> outdated = Arrays.stream(Faction.values()).map(f -> f.name())
                .filter(f -> defense.stream().anyMatch(d -> d.getFaction().equals(f) && d.isOutdated())).toList();
        List<String> missing = Arrays.stream(Faction.values()).map(f -> f.name())
                .filter(f -> defense.stream().noneMatch(d -> d.getFaction().equals(f))).toList();
        List<Deck> all = decks.findByOwnerIdOrderByUpdatedAtDesc(userId);
        List<OutdatedDeck> outdatedDecks = all.stream()
                .filter(d -> d.isOutdated())
                .map(d -> new OutdatedDeck(d.getId(), d.getName(), d.getFaction(), d.isDefense()))
                .toList();
        Map<UUID, Long> counts = all.isEmpty() ? Map.of()
                : deckCards.findByDeckIds(all.stream().map(Deck::getId).toList()).stream()
                        .collect(Collectors.groupingBy(c -> c.getId().deckId(), Collectors.counting()));
        List<IncompleteDeck> incomplete = all.stream()
                .map(d -> new IncompleteDeck(d.getId(), d.getName(), d.getFaction(), d.isDefense(),
                        counts.getOrDefault(d.getId(), 0L).intValue()))
                .filter(d -> d.cardCount() < DeckValidator.DECK_SIZE)
                .toList();
        boolean canPlay = outdated.isEmpty() && missing.isEmpty()
                && incomplete.stream().noneMatch(IncompleteDeck::defense);
        return new PlayStatus(canPlay, outdated, missing, outdatedDecks, incomplete);
    }

    /**
     * 409 {@code deck.defense_required} unless the player has a legal defense deck for both factions. First moves the
     * player's decks to the active snapshot ({@link DeckMigrator}), a safety net for a session that outlives a publish:
     * with every deck already on it this does nothing, and a failure is logged without blocking.
     */
    @Transactional(readOnly = true)
    public void requireCanPlay(UUID userId) {
        migrator.migrateOwnerQuietly(userId);
        if (!status(userId).canPlay()) {
            throw new DeckException(HttpStatus.CONFLICT, ErrorCodes.DECK_DEFENSE_REQUIRED);
        }
    }

    /** 409 {@code deck.outdated} or {@code deck.incomplete} for a deck that cannot be selected. */
    public void requireSelectable(Deck deck) {
        if (deck.isOutdated()) {
            throw new DeckException(HttpStatus.CONFLICT, ErrorCodes.DECK_OUTDATED);
        }
        if (deckCards.findByDeckId(deck.getId()).size() < DeckValidator.DECK_SIZE) {
            throw new DeckException(HttpStatus.CONFLICT, ErrorCodes.DECK_INCOMPLETE);
        }
    }
}
