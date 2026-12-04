package quorma.backend.catalogue.admin;

import java.util.ArrayList;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import quorma.backend.catalogue.CardKind;
import quorma.backend.catalogue.PreferredLocales;
import quorma.backend.catalogue.publish.CatalogueException;
import quorma.backend.common.ErrorCodes;
import quorma.backend.text.AbilityPresenter;
import quorma.backend.text.CardAbility;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The abilities of cards in the engine format (a draft being written, an export), described as players read them: the
 * same {@link CardAbility} as the collection, so the backoffice shows the text the game will show without composing it.
 * Nothing is stored or checked against the catalogue; the draft's preview does that.
 */
@Service
public class AbilityDescriber {

    /** More than the cards of a whole export. */
    static final int MAX_CARDS = 2000;

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private final AbilityPresenter presenter;

    public AbilityDescriber(AbilityPresenter presenter) {
        this.presenter = presenter;
    }

    /** One card described; {@code id} is the card's own, echoed back (null if it had none). */
    public record DescribedCard(String id, List<CardAbility> abilities) {
    }

    /** Every card of the body, in order. 400 {@code catalogue.abilities_invalid} if the body is not a list of cards. */
    public List<DescribedCard> describe(JsonNode body, PreferredLocales locales) {
        if (body == null || !body.isArray()) {
            throw invalid("the body is a JSON array of cards");
        }
        if (body.size() > MAX_CARDS) {
            throw invalid("at most " + MAX_CARDS + " cards per call");
        }
        List<DescribedCard> out = new ArrayList<>(body.size());
        for (int i = 0; i < body.size(); i++) {
            JsonNode card = body.get(i);
            if (!card.isObject()) {
                throw invalid("card " + i + " is not an object");
            }
            String id = card.path("id").isString() ? card.get("id").asString() : null;
            String where = id != null ? "card " + id : "card " + i;
            CardKind kind = kind(card.path("kind"), where);
            JsonNode abilities = card.path("abilities");
            if (abilities.isMissingNode() || abilities.isNull()) {
                out.add(new DescribedCard(id, List.of()));
                continue;
            }
            if (!abilities.isArray()) {
                throw invalid(where + ": abilities is not a list");
            }
            for (JsonNode ability : abilities) {
                if (!ability.isObject()) {
                    throw invalid(where + ": every ability is an object");
                }
            }
            try {
                out.add(new DescribedCard(id, presenter.present(MAPPER.writeValueAsString(abilities), kind, locales)));
            } catch (RuntimeException e) {
                throw invalid(where + ": " + e.getMessage());
            }
        }
        return out;
    }

    private static CardKind kind(JsonNode node, String where) {
        if (node.isString()) {
            for (CardKind k : CardKind.values()) {
                if (k.name().equals(node.asString())) {
                    return k;
                }
            }
        }
        throw invalid(where + ": kind must be CREATURE, SPELL or EQUIPMENT");
    }

    private static CatalogueException invalid(String reason) {
        return new CatalogueException(HttpStatus.BAD_REQUEST, ErrorCodes.CATALOGUE_ABILITIES_INVALID, reason);
    }
}
