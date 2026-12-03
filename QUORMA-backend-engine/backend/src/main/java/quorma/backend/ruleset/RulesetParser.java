package quorma.backend.ruleset;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Splits the ruleset Markdown into sections and numbered rules: one rule per list item of a section ({@code 7.8},
 * {@code 3.1.4}), or the whole section as one rule when it has no numbered items ({@code 1}). Numbering and headings
 * are read from the file. The «In breve» of a section and the «Esempio» blocks of a rule are taken apart, and what only
 * names a repository file is dropped, so what comes out is what a player reads.
 */
final class RulesetParser {

    private static final Pattern H2 = Pattern.compile("^##\\s+(\\d+)\\.\\s+(.+?)\\s*$");
    private static final Pattern H3 = Pattern.compile("^###\\s+(\\d+(?:\\.\\d+)+)\\.?\\s+(.+?)\\s*$");
    private static final Pattern ITEM = Pattern.compile("^(\\d+)\\.\\s+(.*)$");
    private static final Pattern FILE_REF = Pattern.compile("`[^`]*(?:\\.json|\\.md|_permille|data/)[^`]*`");
    private static final Pattern PAREN_REF = Pattern.compile("\\s*\\((?:\\s*`[^`]*`\\s*,?)+\\)");
    private static final Pattern SENTENCE = Pattern.compile("(?<=[.!?])\\s+(?=[A-ZÀ-Ý«(*])");
    /** A value in square brackets: {@code [12 000]}, {@code [1.100]}, {@code [30]%}. */
    static final Pattern BRACKET = Pattern.compile("(?U)\\[(\\d[\\d.,\\s]*)\\](%?)");
    private static final Pattern LEAD = Pattern.compile("^\\*\\*(.+?)\\*\\*");
    private static final String BRIEF = "> **In breve:**";
    private static final String EXAMPLE = "> **Esempio.**";

    private RulesetParser() {
    }

    /** A section being built. */
    private static final class Building {
        final String number;
        final String title;
        final String parent;
        String summary;
        final List<Ruleset.Rule> rules = new ArrayList<>();

        Building(String number, String title, String parent) {
            this.number = number;
            this.title = title;
            this.parent = parent;
        }
    }

    static Ruleset parse(String version, String hash, String markdown) {
        List<Building> sections = new ArrayList<>();
        Building[] current = {null};
        String[] item = {null};
        String[] note = {null};
        List<String> buf = new ArrayList<>();

        Runnable flush = () -> {
            String text = String.join("\n", buf).strip();
            buf.clear();
            if (text.isEmpty()) {
                return;
            }
            Building s = current[0];
            if (s == null) {
                note[0] = Arrays.stream(text.split("\n")).map(l -> l.replaceFirst("^>\\s?", "")).collect(Collectors.joining("\n")).strip();
            } else if (item[0] != null) {
                s.rules.add(rule(s.number + "." + item[0], text));
            } else {
                // what stands above the first item: the «In breve» and, when the section has no items, the rule itself
                String[] split = takeBrief(text);
                if (split[0] != null) {
                    s.summary = render(split[0]);
                }
                if (!split[1].isBlank()) {
                    s.rules.add(rule(s.number, split[1]));
                }
            }
        };

        for (String line : markdown.replace("\r\n", "\n").split("\n", -1)) {
            if (line.startsWith("# ")) {
                continue;
            }
            Matcher m = H2.matcher(line);
            if (m.matches()) {
                flush.run();
                current[0] = new Building(m.group(1), m.group(2), null);
                sections.add(current[0]);
                item[0] = null;
                continue;
            }
            m = H3.matcher(line);
            if (m.matches()) {
                flush.run();
                String number = m.group(1);
                current[0] = new Building(number, m.group(2), number.substring(0, number.indexOf('.')));
                sections.add(current[0]);
                item[0] = null;
                continue;
            }
            m = ITEM.matcher(line);
            if (current[0] != null && m.matches()) {
                flush.run();
                item[0] = m.group(1);
                buf.add(m.group(2));
                continue;
            }
            buf.add(item[0] != null && line.startsWith("    ") ? line.substring(4) : line);
        }
        flush.run();

        List<Ruleset.Section> out = sections.stream()
                .map(s -> new Ruleset.Section(s.number, "s-" + s.number, s.title, s.parent, s.summary, List.copyOf(s.rules)))
                .toList();
        return new Ruleset(version, hash, "it", note[0], out);
    }

    /** The text above the first item split into the «In breve» (null if none) and the rest. */
    private static String[] takeBrief(String text) {
        List<String> kept = new ArrayList<>();
        StringBuilder brief = null;
        boolean inside = false;
        for (String line : text.split("\n")) {
            String s = line.strip();
            if (s.startsWith(BRIEF)) {
                brief = new StringBuilder(s.substring(BRIEF.length()).strip());
                inside = true;
            } else if (inside && s.startsWith(">")) {
                brief.append(' ').append(s.replaceFirst("^>\\s?", "").strip());
            } else {
                inside = false;
                kept.add(line);
            }
        }
        return new String[] {brief == null ? null : brief.toString().strip(), String.join("\n", kept).strip()};
    }

    private static Ruleset.Rule rule(String number, String raw) {
        List<String> examples = new ArrayList<>();
        String body = takeExamples(raw, examples);
        String text = render(body);
        Matcher lead = LEAD.matcher(text);
        String title = lead.find() ? lead.group(1).replaceAll("[.:\\s]+$", "") : null;
        return new Ruleset.Rule(number, "r-" + number, title, text, BRACKET.matcher(text).find(),
                examples.stream().map(RulesetParser::render).toList());
    }

    /**
     * The rule's text without its «Esempio» blocks; the blocks go to {@code examples} as plain text. An example is a
     * quote line that starts with {@code **Esempio.**} and the quote lines that follow it.
     */
    static String takeExamples(String text, List<String> examples) {
        List<String> kept = new ArrayList<>();
        boolean inside = false;
        for (String line : text.split("\n")) {
            String s = line.strip();
            if (s.startsWith(EXAMPLE)) {
                examples.add(s.substring(EXAMPLE.length()).strip());
                inside = true;
            } else if (inside && s.startsWith(">")) {
                int last = examples.size() - 1;
                examples.set(last, examples.get(last) + " " + s.replaceFirst("^[> ]+", "").strip());
            } else {
                inside = false;
                kept.add(line);
            }
        }
        examples.replaceAll(e -> e.replace("**", ""));
        return String.join("\n", kept).strip();
    }

    /**
     * What a player reads: references to repository files are dropped (a parenthesis that only names a file, or the
     * sentence that says where a value is stored). Tables are left as they are.
     */
    static String render(String text) {
        List<String> out = new ArrayList<>();
        for (String line : text.split("\n", -1)) {
            if (line.stripLeading().startsWith("|")) {
                out.add(line);
                continue;
            }
            line = PAREN_REF.matcher(line).replaceAll("");
            if (FILE_REF.matcher(line).find()) {
                line = Arrays.stream(SENTENCE.split(line)).filter(s -> !FILE_REF.matcher(s).find()).collect(Collectors.joining(" "));
            }
            out.add(line);
        }
        return String.join("\n", out).replaceAll("\n{3,}", "\n\n").strip();
    }
}
