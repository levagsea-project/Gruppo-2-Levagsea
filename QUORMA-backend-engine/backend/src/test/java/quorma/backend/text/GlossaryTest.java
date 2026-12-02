package quorma.backend.text;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

/** Value resolution, the public balance and the glossary, from the real data files and labels, no database. */
class GlossaryTest {

    private static final Locale IT = Locale.ITALIAN;
    private static final Locale EN = Locale.ENGLISH;

    private final LabelService labels = new LabelService();
    private final PublicBalance balance = new PublicBalance();
    private final AbilityCatalogue abilities = new AbilityCatalogue(balance, labels);
    private final GlossaryService service = new GlossaryService(balance, abilities);

    private ResolvedAbility resolve(String id, Map<String, Object> params, Locale l) {
        return abilities.resolve(id, params, l).orElseThrow();
    }

    @Test
    void aParamOnTheCardWinsAndPerMilleBecomesPercent() {
        assertEquals("15", resolve("K_ALLONTANA", Map.of(), IT).values().get("pct"));
        ResolvedAbility card = resolve("EVO_CRESCITA", Map.of("permille", 180), IT);
        assertEquals("18", card.values().get("bonus_pct"));
        assertEquals("12,5", resolve("K_ASSIMILA", Map.of("permille", 125), IT).values().get("pct"));
        assertEquals("12.5", resolve("K_ASSIMILA", Map.of("permille", 125), EN).values().get("pct"));
    }

    @Test
    void aFactorBecomesAMultiplierInTheNumberFormatOfTheLanguage() {
        assertEquals("×1,2", resolve("K_TRABOCCANTE", Map.of(), IT).values().get("multiplier"));
        assertEquals("×1.2", resolve("K_TRABOCCANTE", Map.of(), EN).values().get("multiplier"));
        assertEquals("×1,5", resolve("K_TRABOCCANTE", Map.of("factor", 1500), IT).values().get("multiplier"));
    }

    @Test
    void aRankCodeBecomesALetterAndHasADefault() {
        assertEquals("K", resolve("K_CONTA_COME", Map.of("rank", 13), IT).values().get("rank"));
        assertEquals("10", resolve("K_CONTA_COME", Map.of("rank", 10), IT).values().get("rank"));
        assertEquals("Q", resolve("K_CONTA_COME", Map.of(), IT).values().get("rank"));
    }

    @Test
    void anEnumParamPicksTheWording() {
        ResolvedAbility attacked = resolve("K_ALLONTANA", Map.of("on", "attacked"), IT);
        assertEquals("attacked", attacked.variant());
        assertEquals("game.keyword.K_ALLONTANA.text.attacked", attacked.textKey());
        assertEquals("game.keyword.K_ALLONTANA.text.attack", resolve("K_ALLONTANA", Map.of(), IT).textKey());
        ResolvedAbility flat = resolve("K_SCUDO", Map.of("x", 800, "kind", "flat"), IT);
        assertEquals("game.keyword.K_SCUDO.name.flat", flat.nameKey());
        assertEquals("game.keyword.K_SCUDO.text.flat", flat.textKey());
        assertEquals("800", flat.values().get("x"));
        assertEquals("game.keyword.K_SCUDO.name", resolve("K_SCUDO", Map.of("x", 20), IT).nameKey());
        assertNull(resolve("K_LETALE", Map.of(), IT).variant());
        assertNull(resolve("K_CONTA_COME", Map.of(), IT).variant());
    }

    @Test
    void anUnknownAbilityIsNotResolved() {
        assertTrue(abilities.resolve("K_NOPE", Map.of(), IT).isEmpty());
    }

    @Test
    void everyPlaceholderOfEveryLabelHasAValueAndEveryKeyExists() {
        Map<String, String> it = labels.find("it").orElseThrow().labels();
        Pattern placeholder = Pattern.compile("\\{(\\w+)}");
        for (String id : abilities.ids()) {
            ResolvedAbility a = abilities.defaults(id, IT);
            for (String key : List.of(a.nameKey(), a.textKey(), a.shortKey())) {
                assertTrue(it.containsKey(key), key);
                Matcher m = placeholder.matcher(it.get(key));
                while (m.find()) {
                    assertTrue(a.values().containsKey(m.group(1)), key + " needs {" + m.group(1) + "}");
                }
            }
        }
    }

    @Test
    void theWhitelistKeepsDesignFieldsAndNotesOut() {
        String all = balance.tree().toString();
        for (String design : List.of("stat_cost_pct", "sim=", "x_range", "cap_class", "allowed_ranks", "open_decisions", "themes", "_note")) {
            assertFalse(all.contains(design), design);
        }
        assertEquals(List.of("ruleset_version", "globals", "hand_multipliers_permille", "subfaction_advantage_permille",
                "synergies", "keywords", "evolutions"), List.copyOf(balance.tree().keySet()));
        assertEquals(1200, ((Number) balance.params("keywords", "K_TRABOCCANTE").get("factor")).intValue());
    }

    @Test
    void aWhitelistPathThatDoesNotExistIsAnError() {
        Map<String, Object> raw = new LinkedHashMap<>(Map.of("globals", Map.of("a", 1)));
        assertEquals("{globals={a=1}}", PublicBalance.filter(raw, List.of("globals.a")).toString());
        assertThrows(IllegalStateException.class, () -> PublicBalance.filter(raw, List.of("globals.b")));
        assertTrue(PublicBalance.filter(raw, List.of("keywords.*.params.*")).isEmpty());
    }

    @Test
    void theGlossaryHasEverythingTheClientsNeed() {
        Glossary g = service.glossary(IT);
        assertEquals(12000, g.startingLife());
        assertEquals(700, g.mitigationFloorPermille());
        assertEquals(1100, g.subfactionAdvantage().get("strong"));
        Glossary.HandType full = g.handTypes().stream().filter(h -> h.code().equals("FULL_HOUSE")).findFirst().orElseThrow();
        assertEquals("game.hand_type.full_house", full.labelKey());
        assertEquals("×1,8", full.multiplier());
        assertFalse(g.handTypes().stream().anyMatch(h -> h.code().startsWith("_")));
        assertTrue(g.keywords().stream().allMatch(a -> a.kind().equals("keyword")));
        assertTrue(g.evolutions().stream().allMatch(a -> a.kind().equals("evolution")));
        assertEquals(abilities.ids().size(), g.keywords().size() + g.evolutions().size());
        assertEquals(12, g.suitSynergies().size());
        Glossary.SuitSynergy vincolo3 = g.suitSynergies().get(0);
        assertEquals("VINCOLO_3", vincolo3.id());
        assertEquals("game.synergy.VINCOLO_3.text", vincolo3.textKey());
        assertEquals("600", vincolo3.values().get("atk"));
        Glossary.SuitSynergy frattura5 = g.suitSynergies().stream().filter(s -> s.id().equals("FRATTURA_5")).findFirst().orElseThrow();
        assertEquals(List.of("FRATTURA_4"), frattura5.replaces());
        assertEquals("70", frattura5.values().get("pct"));
        assertEquals("1,2", frattura5.values().get("factor"));
        assertEquals("×1,8", full.multiplier());
        assertEquals("×1.8", service.glossary(EN).handTypes().stream().filter(h -> h.code().equals("FULL_HOUSE")).findFirst().orElseThrow().multiplier());
    }

    @Test
    void theEndpointHasAnEtagAndAnswers304() {
        GlossaryController controller = new GlossaryController(service);
        ResponseEntity<Glossary> first = controller.get("en-US,en;q=0.9", null);
        assertEquals(HttpStatus.OK, first.getStatusCode());
        String etag = first.getHeaders().getFirst(HttpHeaders.ETAG);
        assertEquals("\"" + first.getBody().revision() + "\"", etag);
        assertEquals(HttpStatus.NOT_MODIFIED, controller.get("en-US,en;q=0.9", etag).getStatusCode());
        assertFalse(controller.get(null, null).getBody().revision().equals(first.getBody().revision()));
    }
}
