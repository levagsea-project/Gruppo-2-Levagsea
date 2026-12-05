package quorma.backend.catalogue;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import quorma.backend.pack.Tier;
import quorma.backend.text.AbilityPresenter;
import quorma.backend.text.CardAbility;

/**
 * The public catalogue: the cards a player can know about. A card is in it when it is in the active snapshot of its
 * faction and belongs to at least one set that is not a draft ({@code BOZZA}); a card in no set is in the game but in no
 * pack, and stays out. Nothing of a draft leaks: not the card, not the name of a draft set. Everything shown is printed on
 * the card or is its text; no design data.
 */
@Service
public class CardCatalogueService {

    /**
     * A card of the catalogue.
     *
     * @param tier  {@code TIER_1}..{@code TIER_4} for a creature (label {@code game.tier.tier_1}), null for a spell or equipment
     * @param sets  the released sets the card belongs to
     */
    public record CatalogueCard(String cardCode, String faction, String subfaction, String kind, String suit, Short rank,
                                String tier, Integer atk, Integer def, String name, String flavour, String textLocale,
                                List<CardPresenter.SetRef> sets, List<CardAbility> abilities) {
    }

    /** @param revision a short hash of the content: changes with any card, text or number */
    public record Catalogue(String revision, List<CatalogueCard> cards) {
    }

    private final ActiveSnapshotService activeSnapshots;
    private final CardDefinitionRepository definitions;
    private final CardRepository cards;
    private final CardSetCardRepository links;
    private final CardSetRepository sets;
    private final CardPresenter presenter;
    private final AbilityPresenter abilityPresenter;

    public CardCatalogueService(ActiveSnapshotService activeSnapshots, CardDefinitionRepository definitions, CardRepository cards,
                                CardSetCardRepository links, CardSetRepository sets, CardPresenter presenter,
                                AbilityPresenter abilityPresenter) {
        this.activeSnapshots = activeSnapshots;
        this.definitions = definitions;
        this.cards = cards;
        this.links = links;
        this.sets = sets;
        this.presenter = presenter;
        this.abilityPresenter = abilityPresenter;
    }

    /** The released cards by code, text in the language asked (Italian as the fallback). */
    @Transactional(readOnly = true)
    public Catalogue released(PreferredLocales locales) {
        Map<UUID, CardDefinition> definitionOf = new HashMap<>();
        for (Faction faction : Faction.values()) {
            activeSnapshots.activeId(faction.name()).ifPresent(snapshot ->
                    definitions.findBySnapshotId(snapshot).forEach(d -> definitionOf.put(d.getCardId(), d)));
        }
        if (definitionOf.isEmpty()) {
            return new Catalogue(hash(""), List.of());
        }

        Set<UUID> releasedSets = new HashSet<>();
        Set<String> releasedCodes = new HashSet<>();
        for (CardSet set : sets.findAll()) {
            if (set.getStatus() != CardSetStatus.BOZZA) {
                releasedSets.add(set.getId());
                releasedCodes.add(set.getCode());
            }
        }
        Set<UUID> releasedCards = new HashSet<>();
        for (CardSetCard link : links.findByCardIdIn(definitionOf.keySet())) {
            if (releasedSets.contains(link.getSetId())) {
                releasedCards.add(link.getCardId());
            }
        }

        Map<UUID, CardPresenter.CardFace> faces = presenter.faces(releasedCards, locales);
        List<CatalogueCard> out = new ArrayList<>();
        for (Card card : cards.findAllById(releasedCards)) {
            CardDefinition def = definitionOf.get(card.getId());
            CardPresenter.CardFace face = faces.get(card.getId());
            out.add(new CatalogueCard(card.getCardCode(), card.getFaction(), card.getSubfaction() == null ? null : card.getSubfaction().name(),
                    card.getKind().name(), card.getSuit(), card.getRank(),
                    card.getKind() == CardKind.CREATURE && card.getRank() != null ? Tier.ofRank(card.getRank()).name() : null,
                    def.getAtk(), def.getDef(), face.name(), face.flavour(), face.textLocale(),
                    face.sets().stream().filter(s -> releasedCodes.contains(s.code())).toList(),
                    abilityPresenter.present(def.getAbilities(), card.getKind(), locales)));
        }
        out.sort(Comparator.comparing(CatalogueCard::cardCode));
        return new Catalogue(hash(out.toString()), List.copyOf(out));
    }

    private static String hash(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))).substring(0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
