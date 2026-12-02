package quorma.backend.deck;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.UUID;
import quorma.backend.catalogue.CardPresenter;
import quorma.backend.text.CardAbility;

/**
 * A card in a deck: the owned instance joined with its card and its definition in the deck's snapshot. The text
 * fields follow {@code Accept-Language} like the collection's.
 */
public record DeckCardResponse(UUID cardInstanceId, UUID cardId, String cardCode, String kind, String name,
                               @Schema(description = "The card's flavour text in `textLocale`; null if it has none") String flavour,
                               @Schema(description = "The language `name` and `flavour` are in: the one asked for with Accept-Language if the card has it, else `it`") String textLocale,
                               @Schema(description = "The sets the card belongs to: `code` is the identifier, `name` is in the best language the set has") List<CardPresenter.SetRef> sets,
                               String subfaction, String suit, Short rank, Integer atk, Integer def,
                               @Schema(description = "The card's abilities in card order, resolved: a keyword or Evolution is label keys plus values (text from GET /labels/{locale}), a written effect is a sentence already composed in `textLocale`. See CardAbility.")
                               List<CardAbility> abilities,
                               String deckSlot) {
}
