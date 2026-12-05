package quorma.backend.ruleset;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

/**
 * The active ruleset as the API serves it: the Markdown of {@code docs/rules/regolamento-v<version>.md} (or of its
 * translation of the same version, {@code rulebook-v<version>.md}) split into
 * sections and numbered rules, with no reference to a repository file. The numbers come from the file, so a rewrite
 * that renumbers needs no code.
 *
 * @param version  the ruleset version ({@code 1.0-beta})
 * @param hash     SHA-256 of the Markdown with LF line ends: the same on every checkout, changes with any word
 * @param locale   the language of the text: {@code it} (the text that applies) or a translation ({@code en})
 * @param note     the status note above the first section (Markdown), null if there is none
 * @param sections the sections in reading order: a top section ({@code 7}) is followed by its subsections ({@code 7.3})
 */
public record Ruleset(String version, String hash, String locale, String note, List<Section> sections) {

    /**
     * @param number  {@code 7} or {@code 7.3}
     * @param anchor  {@code s-7}, {@code s-7.3}: a stable id for a link to the whole section
     * @param title   the heading ({@code Fase di Valutazione})
     * @param parent  the number of the top section for a subsection, null for a top section
     * @param summary the summary of the section («In breve», «In short»; Markdown), null if it has none
     * @param rules   the numbered rules of the section, or the section's own text as one rule when it has no numbered items
     */
    public record Section(String number, String anchor, String title, String parent, String summary, List<Rule> rules) {
    }

    /**
     * @param number      {@code 7.8}, {@code 4.1.2}; the section's own number when it has no numbered items
     * @param anchor      {@code r-7.8}: a stable id for a link to this rule
     * @param title       the bold words an item opens with ({@code Obiettivo}), null if it has none
     * @param text        the rule as Markdown, examples left out
     * @param provisional true if it writes a number in square brackets, the mark of a value not yet set; the current
     *                    rulebook writes none, so it is false
     * @param examples    the example blocks of the rule, as plain text: they help to understand, they add no rule
     */
    public record Rule(String number, String anchor, String title, String text,
                       @Schema(description = "True if the rule writes a number in square brackets, the mark of a value not yet set. The current rulebook writes none: its numbers are the game's own") boolean provisional,
                       List<String> examples) {
    }
}
