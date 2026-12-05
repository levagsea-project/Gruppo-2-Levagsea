package quorma.backend.catalogue.admin;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;
import quorma.backend.catalogue.PreferredLocales;
import quorma.backend.catalogue.publish.CatalogueException;
import quorma.backend.text.AbilityCatalogue;
import quorma.backend.text.AbilityPresenter;
import quorma.backend.text.EffectComposer;
import quorma.backend.text.LabelService;
import quorma.backend.text.PublicBalance;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Cards in the engine format described for the backoffice, as the player's card responses describe them. */
class AbilityDescriberTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private final LabelService labels = new LabelService();
    private final AbilityCatalogue catalogue = new AbilityCatalogue(new PublicBalance(), labels);
    private final AbilityDescriber describer =
            new AbilityDescriber(new AbilityPresenter(labels, catalogue, new EffectComposer(labels, catalogue)));

    private static JsonNode json(String s) {
        return MAPPER.readTree(s);
    }

    @Test
    void everyCardComesBackInOrderWithItsAbilities() {
        List<AbilityDescriber.DescribedCard> out = describer.describe(json("""
                [{"id":"A","kind":"CREATURE","rank":7,"abilities":[{"id":"K_SCUDO","params":{"x":800,"kind":"flat"}},{"id":"K_NOT_LIVE"}]},
                 {"id":"B","kind":"SPELL","abilities":[{"expansions":[{"trigger_id":"T0","effect_id":"E10","target_id":"S1","duration":"D_Istantanea"}]}]},
                 {"kind":"EQUIPMENT","abilities":null}]"""), PreferredLocales.parse("en"));

        assertEquals(3, out.size());
        assertEquals("A", out.get(0).id());
        assertEquals(1, out.get(0).abilities().size()); // the id that is not live is left out, as in the collection
        assertEquals("game.keyword.K_SCUDO.text.flat", out.get(0).abilities().get(0).textKey());
        assertEquals("written", out.get(1).abilities().get(0).kind());
        assertEquals("en", out.get(1).abilities().get(0).textLocale());
        assertTrue(out.get(1).abilities().get(0).text() != null);
        assertNull(out.get(2).id());
        assertTrue(out.get(2).abilities().isEmpty());
    }

    @Test
    void whatIsNotAListOfCardsIsRefused() {
        for (String body : List.of(
                "{\"id\":\"A\"}",
                "[1]",
                "[{\"id\":\"A\",\"kind\":\"creature\"}]",
                "[{\"id\":\"A\",\"kind\":\"CREATURE\",\"abilities\":{}}]",
                "[{\"id\":\"A\",\"kind\":\"CREATURE\",\"abilities\":[\"K_SCUDO\"]}]")) {
            CatalogueException e = assertThrows(CatalogueException.class, () -> describer.describe(json(body), PreferredLocales.DEFAULT), body);
            assertEquals("catalogue.abilities_invalid", e.code(), body);
        }
    }
}
