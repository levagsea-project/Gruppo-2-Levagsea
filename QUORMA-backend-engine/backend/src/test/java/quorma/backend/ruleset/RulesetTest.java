package quorma.backend.ruleset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import quorma.backend.catalogue.PreferredLocales;

/** The ruleset as served, from the real rulebook in the jar. */
class RulesetTest {

    private final RulesetService service = new RulesetService();

    @Test
    void theActiveRulesetIsSplitIntoSectionsAndNumberedRules() {
        Ruleset r = service.active();
        assertEquals("1.0-beta", r.version());
        assertEquals("it", r.locale());
        assertEquals(64, r.hash().length());
        assertNotNull(r.note(), "the status note above the first section");

        List<Ruleset.Section> tops = r.sections().stream().filter(s -> s.parent() == null).toList();
        assertTrue(tops.size() >= 10);
        for (Ruleset.Section s : tops) {
            assertNotNull(s.summary(), "section " + s.number() + " has its «In breve»");
            assertFalse(s.summary().contains("In breve"));
        }
        Set<String> anchors = new HashSet<>();
        for (Ruleset.Section s : r.sections()) {
            assertTrue(anchors.add(s.anchor()), s.anchor());
            for (Ruleset.Rule rule : s.rules()) {
                assertTrue(anchors.add(rule.anchor()), rule.anchor());
                assertEquals("r-" + rule.number(), rule.anchor());
            }
        }
        assertEquals("Regole d'Oro", r.sections().get(0).title());
        assertEquals("0.0", r.sections().get(0).rules().get(0).number());
        assertEquals("Nessuna decisione", r.sections().get(0).rules().get(0).title());
    }

    @Test
    void theEnglishTranslationHasTheSameVersionAndNumbering() {
        Ruleset it = service.active();
        Ruleset en = service.active(PreferredLocales.parse("en"));
        assertEquals("en", en.locale());
        assertEquals(it.version(), en.version());
        assertNotNull(en.note());
        assertEquals(it.sections().stream().map(Ruleset.Section::anchor).toList(), en.sections().stream().map(Ruleset.Section::anchor).toList());
        for (int i = 0; i < it.sections().size(); i++) {
            Ruleset.Section a = it.sections().get(i);
            Ruleset.Section b = en.sections().get(i);
            assertEquals(a.rules().stream().map(Ruleset.Rule::anchor).toList(), b.rules().stream().map(Ruleset.Rule::anchor).toList(), a.anchor());
            assertEquals(a.summary() == null, b.summary() == null, a.anchor() + " «In short»");
            for (int j = 0; j < a.rules().size(); j++) {
                Ruleset.Rule ra = a.rules().get(j);
                Ruleset.Rule rb = b.rules().get(j);
                assertEquals(ra.provisional(), rb.provisional(), ra.number() + " provisional");
                assertEquals(ra.examples().size(), rb.examples().size(), ra.number() + " examples");
                assertEquals(ra.title() == null, rb.title() == null, ra.number() + " title");
            }
        }
        assertEquals("Golden Rules", en.sections().get(0).title());
        assertEquals("No decisions", en.sections().get(0).rules().get(0).title());
        assertFalse(en.sections().get(0).summary().contains("In short"));
    }

    @Test
    void theLanguageFollowsAcceptLanguageWithItalianAsTheFallback() {
        assertEquals("it", service.active(PreferredLocales.parse(null)).locale());
        assertEquals("it", service.active(PreferredLocales.parse("fr")).locale());
        assertEquals("en", service.active(PreferredLocales.parse("en-US,en;q=0.9")).locale());
        assertEquals("en", service.active(PreferredLocales.parse("de, en;q=0.5")).locale());
        assertEquals("it", service.active(PreferredLocales.parse("it, en;q=0.5")).locale());
    }

    @Test
    void whatOnlyNamesARepositoryFileAndWorkedExamplesAreNotInTheText() {
        for (String locale : new String[] {"it", "en"}) {
            Ruleset r = service.active(PreferredLocales.parse(locale));
            assertEquals(locale, r.locale());
            noFileNamesOrExamples(r.sections().stream().flatMap(s -> s.rules().stream()).toList());
        }
    }

    private static void noFileNamesOrExamples(List<Ruleset.Rule> rules) {
        boolean example = false;
        boolean provisional = false;
        for (Ruleset.Rule rule : rules) {
            assertFalse(rule.text().contains("Esempio.**") || rule.text().contains("Example.**"), rule.number() + " keeps an example in its text");
            assertFalse(rule.text().matches("(?s).*`[^`]*(\\.json|\\.md|data/)[^`]*`.*"), rule.number() + " names a file");
            example |= !rule.examples().isEmpty();
            provisional |= rule.provisional();
        }
        assertTrue(example, "some rule has an example, kept apart");
        assertFalse(provisional, "the numbers are the game's own: no rule writes one in square brackets");
    }

    @Test
    void versionsAreOrderedWithAPreReleaseBeforeItsRelease() {
        assertTrue(RulesetService.VERSION_ORDER.compare("1.0-alpha", "1.0") < 0);
        assertTrue(RulesetService.VERSION_ORDER.compare("1.0", "1.1") < 0);
        assertTrue(RulesetService.VERSION_ORDER.compare("1.1", "2.0-alpha") < 0);
        assertTrue(RulesetService.VERSION_ORDER.compare("1.0-alpha", "1.0-beta") < 0);
    }

    @Test
    void theEtagIsTheHashAndAnswers304() {
        RulesetController controller = new RulesetController(service);
        var first = controller.get(null, null);
        assertEquals("\"" + service.active().hash() + "\"", first.getHeaders().getFirst(HttpHeaders.ETAG));
        assertEquals(HttpStatus.NOT_MODIFIED, controller.get(null, "\"" + service.active().hash() + "\"").getStatusCode());
        assertTrue(first.getHeaders().getVary().contains(HttpHeaders.ACCEPT_LANGUAGE));

        var english = controller.get("en", null);
        assertEquals("en", english.getBody().locale());
        assertNotEquals(first.getHeaders().getETag(), english.getHeaders().getETag(), "each language has its own ETag");
        assertEquals(HttpStatus.OK, controller.get("en", "\"" + service.active().hash() + "\"").getStatusCode(),
                "the Italian ETag does not answer 304 for English");
    }
}
