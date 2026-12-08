package quorma.backend.engine;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** {@code engine.replay-services}: read strictly, so a typo stops the start instead of losing an engine. */
class EngineRouterTest {

    @Test
    void emptyMeansNoEngineKept() {
        assertEquals(Map.of(), EngineRouter.parse(""));
        assertEquals(Map.of(), EngineRouter.parse("  "));
        assertEquals(Map.of(), EngineRouter.parse(null));
    }

    @Test
    void pairsAreReadInOrderWithSpacesAndATrailingComma() {
        Map<String, String> pairs = EngineRouter.parse(
                " 1.0.0-beta.1 = http://engine-1-0-0-beta-1:8081 , 1.0.0-beta.2=http://engine-1-0-0-beta-2:8081,");
        assertEquals(List.of("1.0.0-beta.1", "1.0.0-beta.2"), List.copyOf(pairs.keySet()));
        assertEquals("http://engine-1-0-0-beta-1:8081", pairs.get("1.0.0-beta.1"));
    }

    @Test
    void aMalformedEntryOrAVersionListedTwiceStopsTheStart() {
        for (String bad : List.of("1.0.0-beta.1", "=http://a:8081", "1.0.0-beta.1=", "1.0.0-beta.1=engine:8081",
                "1.0.0=http://a:8081,1.0.0=http://b:8081")) {
            IllegalStateException e = assertThrows(IllegalStateException.class, () -> EngineRouter.parse(bad), bad);
            assertTrue(e.getMessage().startsWith("engine.replay-services"), e.getMessage());
        }
    }
}
