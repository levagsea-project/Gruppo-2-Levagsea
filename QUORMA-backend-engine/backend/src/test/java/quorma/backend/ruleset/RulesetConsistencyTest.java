package quorma.backend.ruleset;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The numbers the ruleset writes in its tables and rules agree with the game data: hand multipliers, starting life,
 * subfaction advantage and matchups, suit synergies, and the synergy descriptions in the data against the balance
 * values. A mismatch fails the build: the rulebook and the data are two copies of one rule, and a rewrite of either
 * is the likeliest way for them to drift.
 *
 * <p>The passages are found by what they contain (a table's header, a phrase), not by number, so a renumbering keeps
 * them checked. A passage that cannot be found fails too: the check would otherwise silently stop checking.
 */
class RulesetConsistencyTest {

    private static final JsonMapper MAPPER = JsonMapper.builder().build();
    private static final Path DATA = Path.of("..", "data");
    private static final Pattern PLAIN_NUMBER = Pattern.compile("(?<![\\d.\\[])(\\d+(?:[.,]\\d+)?)(?![\\d\\]])");
    private static final Pattern THOUSANDS_DOT = Pattern.compile("\\d+\\.\\d{3}");

    private final List<Ruleset.Rule> rules = new RulesetService().rules();
    private final List<String> problems = new ArrayList<>();

    private static JsonNode read(String file) throws IOException {
        return MAPPER.readTree(Files.readString(DATA.resolve(file), StandardCharsets.UTF_8));
    }

    private static String fold(String s) {
        return Normalizer.normalize(s, Normalizer.Form.NFC).toLowerCase(Locale.ROOT).strip();
    }

    private static List<String> cells(String line) {
        String s = line.strip();
        if (s.startsWith("|")) {
            s = s.substring(1);
        }
        if (s.endsWith("|")) {
            s = s.substring(0, s.length() - 1);
        }
        return java.util.Arrays.stream(s.split("\\|", -1)).map(String::strip).toList();
    }

    /** The rows of the first table of a rule whose header contains {@code headerWord}, with the rule. */
    private Optional<Map.Entry<Ruleset.Rule, List<List<String>>>> findTable(String headerWord) {
        for (Ruleset.Rule r : rules) {
            List<String> lines = r.text().lines().filter(l -> l.stripLeading().startsWith("|")).toList();
            if (!lines.isEmpty() && lines.get(0).toLowerCase(Locale.ROOT).contains(headerWord.toLowerCase(Locale.ROOT))) {
                return Optional.of(Map.entry(r, lines.stream().skip(2).map(RulesetConsistencyTest::cells).toList()));
            }
        }
        return Optional.empty();
    }

    private static Integer digits(String s) {
        String d = s.replaceAll("\\D", "");
        return d.isEmpty() ? null : Integer.parseInt(d);
    }

    /** The numbers in square brackets of a text; {@code [1.100]} is per-mille written with a thousands dot. */
    private static List<Double> bracketNumbers(String text) {
        List<Double> out = new ArrayList<>();
        Matcher m = RulesetParser.BRACKET.matcher(text);
        while (m.find()) {
            String raw = m.group(1).replaceAll("(?U)\\s", "");
            out.add(THOUSANDS_DOT.matcher(raw).matches() ? Double.parseDouble(raw.replace(".", "")) : Double.parseDouble(raw.replace(",", ".")));
        }
        return out;
    }

    private static List<Double> plainNumbers(String text) {
        List<Double> out = new ArrayList<>();
        Matcher m = PLAIN_NUMBER.matcher(text);
        while (m.find()) {
            out.add(Double.parseDouble(m.group(1).replace(",", ".")));
        }
        return out;
    }

    /** A number in the text matches a data value as written, as a factor (1200 is 1.2) or as the percent of a per-mille (800 is 80). */
    private static boolean matches(double n, List<Double> values) {
        return values.stream().anyMatch(v -> List.of(v, v / 1000, v / 10).stream().anyMatch(c -> Math.abs(n - c) < 1e-9));
    }

    private void compareNumbers(String text, Map<String, JsonNode> values, String where) {
        List<Double> nums = values.values().stream().filter(JsonNode::isNumber).map(JsonNode::asDouble).toList();
        List<Double> brackets = bracketNumbers(text);
        for (double b : brackets) {
            if (!matches(b, nums)) {
                problems.add(where + " writes " + fmt(b) + " and the data have " + values);
            }
        }
        List<Double> all = new ArrayList<>(brackets);
        all.addAll(plainNumbers(text));
        values.forEach((k, v) -> {
            if (v.isNumber() && all.stream().noneMatch(b -> matches(b, List.of(v.asDouble())))) {
                problems.add(where + " does not write the value of the data " + k + " = " + v);
            }
        });
    }

    private static String fmt(double n) {
        return n == Math.rint(n) ? String.valueOf((long) n) : String.valueOf(n);
    }

    private static Map<String, JsonNode> entries(JsonNode object) {
        Map<String, JsonNode> out = new LinkedHashMap<>();
        object.propertyNames().stream().filter(k -> !k.startsWith("_")).forEach(k -> out.put(k, object.get(k)));
        return out;
    }

    @Test
    void theRulebookAgreesWithTheData() throws IOException {
        JsonNode balance = read("balance.json");
        JsonNode labels = read("labels/it.json");
        JsonNode subfactions = read("subfactions.json").get("subfactions");
        JsonNode synergies = read("synergies.json");

        checkHands(balance, labels);
        checkLife(balance);
        checkAdvantage(balance);
        checkMatchups(subfactions);
        checkSynergies(balance, synergies);

        assertEquals(List.of(), problems, "the ruleset and the data disagree");
    }

    private void checkHands(JsonNode balance, JsonNode labels) {
        Map<String, JsonNode> hands = entries(balance.get("hand_multipliers_permille"));
        var found = findTable("Moltiplicatore");
        if (found.isEmpty()) {
            problems.add("the ruleset has no table of hand multipliers (header with «Moltiplicatore»)");
            return;
        }
        Ruleset.Rule r = found.get().getKey();
        Map<String, String> byName = new LinkedHashMap<>();
        hands.keySet().forEach(k -> byName.put(fold(labels.path("game.hand_type." + k.toLowerCase(Locale.ROOT)).asString(k)), k));
        List<String> seen = new ArrayList<>();
        for (List<String> row : found.get().getValue()) {
            String key = byName.get(fold(row.get(0)));
            if (key == null) {
                problems.add("§" + r.number() + ": the hand «" + row.get(0) + "» has no multiplier in the data");
                continue;
            }
            seen.add(key);
            Integer written = digits(row.get(row.size() - 1));
            if (written == null || written != hands.get(key).asInt()) {
                problems.add("§" + r.number() + " " + row.get(0) + " has " + row.get(row.size() - 1) + ", the data " + hands.get(key) + " per-mille");
            }
        }
        hands.forEach((k, v) -> {
            if (!seen.contains(k) && v.asInt() != 0) {
                problems.add("§" + r.number() + ": the hand " + k + " of the data is missing from the table");
            }
        });
    }

    private void checkLife(JsonNode balance) {
        long life = balance.get("globals").get("starting_life").asLong();
        Optional<Ruleset.Rule> rule = rules.stream().filter(r -> r.text().contains("punti vita") && RulesetParser.BRACKET.matcher(r.text()).find()).findFirst();
        if (rule.isEmpty()) {
            problems.add("the ruleset does not say the starting life (a rule with «punti vita» and a number in brackets)");
            return;
        }
        List<Double> written = bracketNumbers(rule.get().text());
        if ((long) (double) written.get(0) != life) {
            problems.add("§" + rule.get().number() + " writes " + fmt(written.get(0)) + " life, the data " + life);
        }
    }

    private void checkAdvantage(JsonNode balance) {
        Map<String, JsonNode> adv = entries(balance.get("subfaction_advantage_permille"));
        Optional<Ruleset.Rule> rule = rules.stream().filter(r -> r.text().contains("forte contro il difensore") && r.text().contains("moltiplicato per")).findFirst();
        if (rule.isEmpty()) {
            problems.add("the ruleset does not say the subfaction advantage (a rule with «forte contro il difensore … moltiplicato per»)");
            return;
        }
        Pattern times = Pattern.compile("moltiplicato per\\s+(\\d+(?:[.,]\\d+)?)");
        for (String[] pair : new String[][] {{"forte contro il difensore", "strong"}, {"debole contro il difensore", "weak"}}) {
            String line = rule.get().text().lines().filter(l -> l.contains(pair[0]) && l.contains("moltiplicato per")).findFirst().orElse("");
            Matcher m = times.matcher(line);
            boolean ok = m.find() && Math.round(Double.parseDouble(m.group(1).replace(",", ".")) * 1000) == adv.get(pair[1]).asLong();
            if (!ok) {
                problems.add("§" + rule.get().number() + " (" + pair[0] + ") writes " + (m.find(0) ? m.group(1) : "?") + ", the data " + adv.get(pair[1]) + " per-mille");
            }
        }
    }

    private void checkMatchups(JsonNode subfactions) {
        Map<String, JsonNode> subs = new LinkedHashMap<>();
        entries(subfactions).forEach((k, v) -> subs.put(fold(k), v));
        var found = findTable("Forte Contro");
        if (found.isEmpty()) {
            problems.add("the ruleset has no table of subfaction matchups (header with «Forte contro»)");
            return;
        }
        Ruleset.Rule r = found.get().getKey();
        for (List<String> row : found.get().getValue()) {
            JsonNode s = subs.get(fold(row.get(0)));
            if (s == null) {
                problems.add("§" + r.number() + ": the subfaction «" + row.get(0) + "» is not in the data");
            } else if (!fold(s.path("strong_against").asString("")).equals(fold(row.get(1)))
                    || !fold(s.path("weak_against").asString("")).equals(fold(row.get(2)))) {
                problems.add("§" + r.number() + " " + row.get(0) + " strong against " + row.get(1) + ", weak against " + row.get(2)
                        + "; the data " + s.path("strong_against").asString() + " and " + s.path("weak_against").asString());
            }
        }
    }

    private void checkSynergies(JsonNode balance, JsonNode synergies) {
        Map<String, JsonNode> data = entries(synergies);
        var found = findTable("Seme");
        if (found.isEmpty()) {
            problems.add("the ruleset has no table of suit synergies (header with «Seme»)");
        } else {
            Ruleset.Rule r = found.get().getKey();
            for (List<String> row : found.get().getValue()) {
                String id = row.get(0).toUpperCase(Locale.ROOT) + "_" + row.get(1);
                if (!data.containsKey(id)) {
                    problems.add("§" + r.number() + ": the synergy " + row.get(0) + " " + row.get(1) + " is not in the data");
                    continue;
                }
                compareNumbers(row.get(2), entries(balance.get("synergies").get(id)), "§" + r.number() + " " + row.get(0) + " " + row.get(1));
            }
        }
        data.forEach((id, s) -> compareNumbers(s.path("description").asString(""), entries(balance.get("synergies").get(id)),
                "the description of " + id + " in the data"));
        assertTrue(data.size() >= 12);
    }
}
