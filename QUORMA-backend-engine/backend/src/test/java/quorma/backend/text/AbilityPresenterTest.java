package quorma.backend.text;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.api.Test;
import quorma.backend.catalogue.CardKind;
import quorma.backend.catalogue.PreferredLocales;

/** What a card's abilities become in the API. */
class AbilityPresenterTest {

    private static final String JSON = """
            [{"id":"K_SCUDO","params":{"x":800,"kind":"flat"}},
             {"id":"EVO_CRESCITA","params":{"permille":180}},
             {"id":"K_NOT_LIVE"},
             {"expansions":[{"trigger_id":"T0","effect_id":"E10","target_id":"S1","duration":"D_Istantanea"}]},
             {"expansions":[{"trigger_id":"T0","effect_id":"E999","target_id":"S1","duration":"D_Permanente"}]}]""";

    private final LabelService labels = new LabelService();
    private final AbilityCatalogue catalogue = new AbilityCatalogue(new PublicBalance(), labels);
    private final AbilityPresenter presenter = new AbilityPresenter(labels, catalogue, new EffectComposer(labels, catalogue));

    @Test
    void keywordsAndEvolutionsAreKeysWithValuesWrittenOnesAreSentences() {
        List<CardAbility> a = presenter.present(JSON, CardKind.CREATURE, PreferredLocales.parse("en-US,en;q=0.9"));
        assertEquals(4, a.size()); // the id that is not live is left out

        assertEquals("keyword", a.get(0).kind());
        assertEquals("game.keyword.K_SCUDO.text.flat", a.get(0).textKey());
        assertEquals("800", a.get(0).values().get("x"));
        assertNull(a.get(0).text());

        assertEquals("evolution", a.get(1).kind());
        assertEquals("18", a.get(1).values().get("bonus_pct"));

        assertEquals("written", a.get(2).kind());
        assertEquals("en", a.get(2).textLocale());
        assertTrue(a.get(2).text() != null && a.get(2).text().length() <= 100);
        assertEquals(a.get(2).text(), a.get(2).shortText());
        assertEquals("game.ability.written.short", a.get(2).shortKey());

        assertNull(a.get(3).text()); // an effect it cannot describe: no sentence, still listed
        assertNull(a.get(3).shortText());
    }

    @Test
    void noAbilitiesIsAnEmptyList() {
        assertTrue(presenter.present(null, CardKind.SPELL, PreferredLocales.DEFAULT).isEmpty());
        assertTrue(presenter.present("[]", CardKind.SPELL, PreferredLocales.DEFAULT).isEmpty());
    }
}
