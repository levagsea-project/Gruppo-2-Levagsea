package quorma.backend.text;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import quorma.backend.catalogue.CardKind;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Every written ability of the base set can be described, in any language, and nothing is left unfilled. The words are
 * not checked: they are labels and may change freely.
 */
class EffectComposerTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private final LabelService labels = new LabelService();
    private final AbilityCatalogue abilities = new AbilityCatalogue(new PublicBalance(), labels);
    private final EffectComposer composer = new EffectComposer(labels, abilities);

    private static JsonNode baseSet() throws IOException {
        return MAPPER.readTree(Files.readString(Path.of("..", "data", "sets", "BASE.json"), StandardCharsets.UTF_8));
    }

    @Test
    void everyWrittenAbilityOfTheBaseSetHasASentenceWithNothingLeftUnfilled() throws IOException {
        for (Locale locale : List.of(Locale.ITALIAN, Locale.ENGLISH)) {
            int checked = 0;
            for (JsonNode card : baseSet().get("cards")) {
                JsonNode abilitiesOfCard = card.path("abilities");
                for (int i = 0; i < abilitiesOfCard.size(); i++) {
                    JsonNode expansions = abilitiesOfCard.get(i).path("expansions");
                    if (!expansions.isArray()) {
                        continue;
                    }
                    List<JsonNode> list = new ArrayList<>();
                    expansions.forEach(list::add);
                    CardKind kind = CardKind.valueOf(card.get("kind").asString().toUpperCase(Locale.ROOT));
                    String where = card.get("id").asString() + " ability " + i + " in " + locale;
                    String text = composer.compose(list, kind, locale).orElse(null);
                    assertTrue(text != null && !text.isBlank(), where + " has no sentence");
                    assertFalse(text.contains("{") || text.contains("}"), where + " has an unfilled placeholder: " + text);
                    checked++;
                }
            }
            assertEquals(72, checked);
        }
    }

    @Test
    void anExpansionItCannotDescribeGivesNoSentence() throws IOException {
        JsonNode x = MAPPER.readTree("{\"trigger_id\":\"T0\",\"effect_id\":\"E999\",\"target_id\":\"S1\",\"duration\":\"D_Permanente\"}");
        assertTrue(composer.compose(List.of(x), CardKind.CREATURE, Locale.ITALIAN).isEmpty());
        JsonNode y = MAPPER.readTree("{\"trigger_id\":\"T999\",\"effect_id\":\"E10\",\"target_id\":\"S1\",\"duration\":\"D_Istantanea\"}");
        assertTrue(composer.compose(List.of(y), CardKind.CREATURE, Locale.ITALIAN).isEmpty());
    }
}
