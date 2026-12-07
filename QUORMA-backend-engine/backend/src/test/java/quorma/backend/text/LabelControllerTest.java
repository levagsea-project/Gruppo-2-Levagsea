package quorma.backend.text;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;

/** The labels endpoint without a database: the files of data/labels as they are in the jar. */
class LabelControllerTest {

    private final LabelController controller = new LabelController(new LabelService());

    private Labels body(ResponseEntity<?> r) {
        assertEquals(HttpStatus.OK, r.getStatusCode());
        return (Labels) r.getBody();
    }

    @Test
    void italianHasTheErrorCodesTheGameVocabularyAndTheAbilityText() {
        Labels it = body(controller.get("it", null));
        assertEquals("it", it.locale());
        assertEquals("Resistenza Umana", it.labels().get("game.faction.resistenza_umana"));
        assertEquals("Scudo {x}%", it.labels().get("game.keyword.K_SCUDO.name"));
        assertTrue(it.labels().containsKey("game.evolution.EVO_CRESCITA.text"));
        assertTrue(it.labels().containsKey("game.keyword.K_ALLONTANA.text.attacked"));
    }

    @Test
    void anotherLanguageIsMergedOverItalianSoItIsAlwaysComplete() {
        Labels it = body(controller.get("it", null));
        Labels en = body(controller.get("en", null));
        assertEquals(it.labels().keySet(), en.labels().keySet());
        assertEquals("Human Resistance", en.labels().get("game.faction.resistenza_umana"));
        assertEquals("Bond", en.labels().get("game.suit.vincolo"));
        assertEquals("Shield {x}%", en.labels().get("game.keyword.K_SCUDO.name"));
        assertEquals("Unknown label language", en.labels().get("labels.locale_unknown"));
        assertNotEquals(it.revision(), en.revision());
    }

    @Test
    void aRegionIsDroppedWhenThereIsNoExactFile() {
        assertEquals("en", body(controller.get("en-US", null)).locale());
    }

    @Test
    void theEtagIsTheRevisionAndAMatchingOneGets304() {
        ResponseEntity<?> first = controller.get("it", null);
        String etag = first.getHeaders().getFirst(HttpHeaders.ETAG);
        assertEquals("\"" + ((Labels) first.getBody()).revision() + "\"", etag);
        ResponseEntity<?> again = controller.get("it", etag);
        assertEquals(HttpStatus.NOT_MODIFIED, again.getStatusCode());
        assertEquals(HttpStatus.OK, controller.get("it", "\"old\"").getStatusCode());
    }

    @Test
    void anUnknownLanguageIs404WithACode() {
        ResponseEntity<?> r = controller.get("xx", null);
        assertEquals(HttpStatus.NOT_FOUND, r.getStatusCode());
        assertEquals("labels.locale_unknown", ((ProblemDetail) r.getBody()).getProperties().get("code"));
    }
}
