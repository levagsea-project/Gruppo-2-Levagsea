package quorma.backend.text;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * The part of {@code data/balance.json} that may leave the server. Everything else in the file is design data (stat
 * costs, families, simulation results, ranges, open decisions) and never reaches a client or an assistant.
 *
 * <p>The whitelist names fields, not sections: {@code keywords.*.params.*} sends a keyword's default values and nothing
 * else of its entry. {@code *} matches one level and keys that start with {@code _} (notes) are never sent. A path
 * without {@code *} must exist, so a renamed key stops the backend at startup instead of silently dropping a number.
 * A new field stays private until it is listed here. Everything that reads balance numbers for text goes through this
 * class and sees only the filtered tree.
 */
@Component
public class PublicBalance {

    /** The fields that may be sent. */
    static final List<String> ALLOWED = List.of(
            "ruleset_version",
            "globals.starting_life",
            "globals.mitigation_floor_permille",
            "hand_multipliers_permille.*",
            "subfaction_advantage_permille.*",
            "synergies.*.*",
            "keywords.*.params.*",
            "keywords.*.display.*",
            "evolutions.*.params.*",
            "evolutions.*.display.*");

    private final Map<String, Object> tree;

    public PublicBalance() {
        Map<String, Object> raw;
        try (InputStream in = new ClassPathResource("game-data/balance.json").getInputStream()) {
            raw = JsonMapper.builder().build().readValue(in, new TypeReference<LinkedHashMap<String, Object>>() { });
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        this.tree = filter(raw, ALLOWED);
    }

    /** Applies a whitelist to a tree (the tree of balance.json); package-visible for the tests. */
    @SuppressWarnings("unchecked")
    static Map<String, Object> filter(Map<String, Object> raw, List<String> allowed) {
        Map<String, Object> out = new LinkedHashMap<>();
        for (String path : allowed) {
            copy(raw, out, path.split("\\."), 0, path, path.contains("*"));
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    private static void copy(Map<String, Object> src, Map<String, Object> dst, String[] parts, int i, String path, boolean tolerant) {
        String key = parts[i];
        boolean last = i == parts.length - 1;
        if (key.equals("*")) {
            for (Map.Entry<String, Object> e : src.entrySet()) {
                if (!e.getKey().startsWith("_")) {
                    take(e.getKey(), e.getValue(), dst, parts, i, path, tolerant, last);
                }
            }
        } else if (src.containsKey(key)) {
            take(key, src.get(key), dst, parts, i, path, tolerant, last);
        } else if (!tolerant) {
            throw new IllegalStateException("The public balance names '" + path + "' but balance.json has no '" + key + "'");
        }
    }

    @SuppressWarnings("unchecked")
    private static void take(String key, Object value, Map<String, Object> dst, String[] parts, int i, String path, boolean tolerant, boolean last) {
        if (last) {
            dst.put(key, value);
        } else if (value instanceof Map<?, ?> child) {
            Map<String, Object> sub = (Map<String, Object>) dst.computeIfAbsent(key, k -> new LinkedHashMap<String, Object>());
            copy((Map<String, Object>) child, sub, parts, i + 1, path, tolerant);
        } else if (!tolerant) {
            throw new IllegalStateException("The public balance names '" + path + "' but '" + key + "' is not a section");
        }
    }

    /** The whole public tree. */
    public Map<String, Object> tree() {
        return tree;
    }

    /** A section of the public tree ({@code keywords}, {@code hand_multipliers_permille}...); empty if there is none. */
    @SuppressWarnings("unchecked")
    public Map<String, Object> section(String name) {
        return tree.get(name) instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
    }

    /** The default parameters of a keyword or Evolution. */
    @SuppressWarnings("unchecked")
    public Map<String, Object> params(String table, String id) {
        return section(table).get(id) instanceof Map<?, ?> entry && entry.get("params") instanceof Map<?, ?> p
                ? (Map<String, Object>) p : Map.of();
    }

    /** The ready-made placeholder values of a keyword or Evolution (percentages, a maximum number of stacks...). */
    @SuppressWarnings("unchecked")
    public Map<String, Object> display(String table, String id) {
        return section(table).get(id) instanceof Map<?, ?> entry && entry.get("display") instanceof Map<?, ?> d
                ? (Map<String, Object>) d : Map.of();
    }

    public Object rulesetVersion() {
        return tree.get("ruleset_version");
    }
}
