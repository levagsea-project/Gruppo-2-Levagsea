package quorma.backend.ruleset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;

/** The ruleset as served, from the real rulebook in the jar. */
class RulesetTest {

    private final RulesetService service = new RulesetService();

    @Test
    void theActiveRulesetIsSplitIntoSectionsAndNumberedRules() {
        Ruleset r = service.active();
        assertEquals("1.0-alpha", r.version());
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
    void whatOnlyNamesARepositoryFileAndWorkedExamplesAreNotInTheText() {
        boolean example = false;
        boolean provisional = false;
        for (Ruleset.Rule rule : service.rules()) {
            assertFalse(rule.text().contains("Esempio.**"), rule.number() + " keeps an example in its text");
            assertFalse(rule.text().matches("(?s).*`[^`]*(\\.json|\\.md|data/)[^`]*`.*"), rule.number() + " names a file");
            example |= !rule.examples().isEmpty();
            provisional |= rule.provisional();
        }
        assertTrue(example, "some rule has an example, kept apart");
        assertTrue(provisional, "some rule writes a provisional number");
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
        var first = controller.get(null);
        assertEquals("\"" + service.active().hash() + "\"", first.getHeaders().getFirst(HttpHeaders.ETAG));
        assertEquals(HttpStatus.NOT_MODIFIED, controller.get("\"" + service.active().hash() + "\"").getStatusCode());
    }
}
