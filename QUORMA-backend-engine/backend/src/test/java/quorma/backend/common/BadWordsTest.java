package quorma.backend.common;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.Test;

/** The bundled lists refuse the obvious names and their usual disguises, and leave innocent names alone. */
class BadWordsTest {

    private final BadWords words = BadWords.standard();

    @ParameterizedTest
    @ValueSource(strings = {
        "cazzo", "Cazzone99", "testadicazzo", "merdaccia", "Stronzo", "porcoddio", "vaffanculo",
        "C4zz0", "c_a_z_z_o", "m.e.r.d.a", "5tr0nz0", "cu1o", "CAZZZZO",
        "figa", "il.culo", "Troia", "zoccola_92",
        "fuck", "xX_FuCk_Xx", "fuuuuck", "f_u_c_k", "sh.it", "bullshit", "motherfucker", "a.s.s", "the-ass",
        "nigger", "rapist", "Rapist_1", "hitler88", "sticchio"})
    void refusesBadNames(String name) {
        assertTrue(words.matches(name), name);
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "Mattia", "player_one", "Levagsea", "QUORMA.fan",
        // An "=" word inside an innocent one.
        "classic", "passione", "assassin", "Peacock", "Dickens", "magnifica", "pacifica", "fagiolo", "canale",
        "analisi", "nazionale", "produce", "negroni", "zoccolo", "therapist", "grapefruit", "swanky", "title",
        "calcolo", "ridicolo", "Titano", "documento",
        // Parts that only spell a word when glued together.
        "sushi_tom", "sus.hit",
        // An allowed word.
        "Scunthorpe"})
    void allowsInnocentNames(String name) {
        assertFalse(words.matches(name), name);
    }

    @Test
    void nullAndEmptyHoldNothing() {
        assertFalse(words.matches(null));
        assertFalse(words.matches(""));
    }

    @Test
    void readsTheFileFormat() {
        BadWords custom = BadWords.parse("test", List.of(
                "# a comment", "", "  bad  # trailing comment", "=short", "!badge"));
        assertTrue(custom.matches("verybadname"));
        assertTrue(custom.matches("my.short"));
        assertFalse(custom.matches("shortcut"));
        assertFalse(custom.matches("badge"));
        assertTrue(custom.matches("badge_bad"));
    }

    @Test
    void refusesAMalformedEntry() {
        assertThrows(IllegalArgumentException.class, () -> BadWords.parse("test", List.of("two words")));
        assertThrows(IllegalArgumentException.class, () -> BadWords.parse("test", List.of("Upper")));
        assertThrows(IllegalArgumentException.class, () -> BadWords.parse("test", List.of("=")));
    }

    @Test
    void theConstraintUsesTheLists() {
        NoBadWords.Validator validator = new NoBadWords.Validator();
        assertTrue(validator.isValid(null, null));
        assertTrue(validator.isValid("Mattia", null));
        assertFalse(validator.isValid("cazzo", null));
    }
}
