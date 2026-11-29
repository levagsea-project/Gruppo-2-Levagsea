package quorma.backend.text;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Works out the numbers of a keyword or Evolution once, here, so no client and no assistant does it: per-mille to
 * percent, a factor to {@code ×1,2}, a rank code to a letter, and the wording picked by an enum param. A param written
 * on the card wins over the default of {@code balance.json}, because some of them change with the Tier.
 *
 * <p>Reads only the public balance ({@link PublicBalance}) and, from {@code keyword.json} and {@code evolutions.json},
 * the shape of each ability's params (which are enums, their defaults), its resolution class and, only to find which other
 * keywords and Evolutions it grants or removes, its expansions.
 */
@Component
public class AbilityCatalogue {

    private static final Map<Integer, String> RANKS = Map.of(1, "A", 11, "J", 12, "Q", 13, "K");
    private static final List<String> PCT_KEYS = List.of("bonus_pct", "pct", "heal_pct", "bonus_pct_per_stack", "heal_pct_base_def");

    /** Param schema of one ability: name to enum default (null for a param that is not an enum). */
    private record Shape(String kind, String table, Map<String, String> enumDefaults, String variantParam,
                         String resolutionClass, List<?> expansions) {
    }

    private final PublicBalance balance;
    private final Map<String, Shape> shapes = new LinkedHashMap<>();
    private final Map<String, String> italian;
    private final LabelService labelService;

    public AbilityCatalogue(PublicBalance balance, LabelService labels) {
        this.balance = balance;
        this.labelService = labels;
        this.italian = labels.find(LabelService.FALLBACK_LOCALE).orElseThrow().labels();
        load("keyword.json", "keyword", "keywords");
        load("evolutions.json", "evolution", "evolutions");
    }

    private void load(String file, String kind, String table) {
        Map<String, Map<String, Object>> raw;
        try (InputStream in = new ClassPathResource("game-data/" + file).getInputStream()) {
            raw = JsonMapper.builder().build().readValue(in, new TypeReference<LinkedHashMap<String, Map<String, Object>>>() { });
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        for (Map.Entry<String, Map<String, Object>> e : raw.entrySet()) {
            String id = e.getKey();
            Map<String, String> enums = new LinkedHashMap<>();
            if (e.getValue().get("params") instanceof Map<?, ?> params) {
                params.forEach((name, spec) -> {
                    if (spec instanceof Map<?, ?> s && "enum".equals(s.get("type")) && s.get("default") != null) {
                        enums.put(String.valueOf(name), String.valueOf(s.get("default")));
                    }
                });
            }
            // The param that picks the wording is the enum one whose values have a sentence of their own.
            String variantParam = enums.entrySet().stream()
                    .filter(en -> italian.containsKey("game." + kind + "." + id + ".text." + en.getValue()))
                    .map(Map.Entry::getKey).findFirst().orElse(null);
            for (String label : List.of("name", "text", "short")) {
                if (!italian.containsKey("game." + kind + "." + id + "." + label)
                        && (variantParam == null || !italian.containsKey("game." + kind + "." + id + "." + label + "." + enums.get(variantParam)))) {
                    throw new IllegalStateException("No label for " + label + " of " + id);
                }
            }
            shapes.put(id, new Shape(kind, table, enums, variantParam, e.getValue().get("class") instanceof String c ? c : null,
                    e.getValue().get("expands_to") instanceof List<?> x ? x : List.of()));
        }
    }

    /** Every keyword and Evolution id, keywords first, in the order of the data files. */
    public List<String> ids() {
        return List.copyOf(shapes.keySet());
    }

    public boolean knows(String id) {
        return shapes.containsKey(id);
    }

    /** An ability with its default values (no param written on a card). */
    public ResolvedAbility defaults(String id, Locale locale) {
        return resolve(id, Map.of(), locale).orElseThrow();
    }

    /**
     * The ability {@code id} with the params a card writes, in the number format of {@code locale}; empty if the id is not a
     * live keyword or Evolution.
     */
    public Optional<ResolvedAbility> resolve(String id, Map<String, ?> cardParams, Locale locale) {
        Shape shape = shapes.get(id);
        if (shape == null) {
            return Optional.empty();
        }
        Map<String, Object> merged = new LinkedHashMap<>(shape.enumDefaults());
        merged.putAll(balance.params(shape.table(), id));
        if (cardParams != null) {
            merged.putAll(cardParams);
        }
        NumberFormat nf = NumberFormat.getNumberInstance(locale);
        nf.setGroupingUsed(false);
        nf.setMaximumFractionDigits(3);

        Map<String, String> values = new LinkedHashMap<>();
        balance.display(shape.table(), id).forEach((k, v) -> values.put(k, String.valueOf(v)));
        Long permille = whole(merged.get("permille"));
        if (permille != null) {
            String pct = tenth(nf, permille);
            PCT_KEYS.forEach(k -> values.put(k, pct));
        }
        Long cost = whole(merged.get("cost_permille"));
        if (cost != null) {
            values.put("cost_pct", tenth(nf, cost));
        }
        Long spill = whole(merged.get("spill_def_permille"));
        if (spill != null) {
            values.put("spill_def_pct", tenth(nf, spill));
        }
        Long factor = whole(merged.get("factor"));
        if (factor != null) {
            values.put("multiplier", "×" + nf.format(BigDecimal.valueOf(factor).movePointLeft(3)));
        }
        Long amount = whole(merged.get("amount"));
        if (amount != null) {
            values.put("life", nf.format(amount));
        }
        for (String key : List.of("x", "max_stacks")) {
            Long n = whole(merged.get(key));
            if (n != null) {
                values.put(key, nf.format(n));
            }
        }
        Object rank = merged.get("rank");
        if (rank != null) {
            Long n = whole(rank);
            values.put("rank", n != null && RANKS.containsKey(n.intValue()) ? RANKS.get(n.intValue()) : String.valueOf(rank));
        }

        String variant = shape.variantParam() == null ? null : String.valueOf(merged.get(shape.variantParam()));
        String base = "game." + shape.kind() + "." + id;
        return Optional.of(new ResolvedAbility(id, shape.kind(), key(base, "name", variant), key(base, "text", variant),
                key(base, "short", variant), variant, shape.resolutionClass(), values));
    }

    /**
     * The keywords and Evolutions that a keyword or Evolution grants or removes (what the popup of a card explains), flat,
     * with the values they have on this card.
     */
    public List<ResolvedAbility> related(String id, Map<String, ?> cardParams, Locale locale) {
        List<ResolvedAbility> out = new ArrayList<>();
        Shape shape = shapes.get(id);
        if (shape != null) {
            collectRelated(shape.expansions(), mergedParams(id, cardParams), locale, new HashSet<>(Set.of(id)), out);
        }
        return out;
    }

    /** The same for the expansions a card writes itself (a written ability). */
    public List<ResolvedAbility> relatedToExpansions(List<?> expansions, Locale locale) {
        List<ResolvedAbility> out = new ArrayList<>();
        collectRelated(expansions, Map.of(), locale, new HashSet<>(), out);
        return out;
    }

    private Map<String, Object> mergedParams(String id, Map<String, ?> cardParams) {
        Map<String, Object> merged = new LinkedHashMap<>(balance.params(shapes.get(id).table(), id));
        if (cardParams != null) {
            merged.putAll(cardParams);
        }
        return merged;
    }

    private static final Pattern PARAM_REF = Pattern.compile("^\\$(?:param|tune\\.[^.]+)\\.(\\w+)$");

    /** E14 and E15 name a keyword, E16 an Evolution; a param written as {@code $param.x} or {@code $tune.ID.x} is read from the ability's own params. */
    private void collectRelated(List<?> expansions, Map<String, Object> merged, Locale locale, Set<String> seen, List<ResolvedAbility> out) {
        for (Object o : expansions) {
            if (!(o instanceof Map<?, ?> x) || !(x.get("effect_params") instanceof Map<?, ?> p)) {
                continue;
            }
            boolean evolution = "E16".equals(x.get("effect_id"));
            Object id = evolution ? p.get("evolution_id") : "E14".equals(x.get("effect_id")) || "E15".equals(x.get("effect_id")) ? p.get("keyword") : null;
            if (!(id instanceof String ability) || !seen.add(ability)) {
                continue;
            }
            Map<String, Object> params = new LinkedHashMap<>();
            if ((evolution ? p.get("evolution_params") : p.get("keyword_params")) instanceof Map<?, ?> raw) {
                raw.forEach((k, v) -> {
                    Object value = v;
                    if (v instanceof String s && PARAM_REF.matcher(s).matches()) {
                        Matcher m = PARAM_REF.matcher(s);
                        m.matches();
                        value = merged.get(m.group(1));
                    }
                    if (value != null) {
                        params.put(String.valueOf(k), value);
                    }
                });
            }
            Optional<ResolvedAbility> described = resolve(ability, params, locale);
            if (described.isPresent()) {
                out.add(described.get());
                collectRelated(shapes.get(ability).expansions(), mergedParams(ability, params), locale, seen, out);
            }
        }
    }

    /**
     * The name of a keyword or Evolution that an effect grants or removes, with the value it has on this card
     * ({@code Scudo 25%}, {@code Crescita 15%}): the name label filled in when it has a placeholder, otherwise the name
     * followed by its number. Empty if the id is not a live keyword or Evolution.
     */
    public Optional<String> grantedName(String id, Map<String, ?> cardParams, Locale locale) {
        Optional<ResolvedAbility> found = resolve(id, cardParams, locale);
        if (found.isEmpty()) {
            return Optional.empty();
        }
        ResolvedAbility a = found.get();
        Map<String, String> labels = labelService.find(locale.toLanguageTag()).orElseThrow().labels();
        String name = labels.get(a.nameKey());
        if (name.contains("{")) {
            return Optional.of(Messages.fill(name, a.values()));
        }
        Map<String, Object> merged = new LinkedHashMap<>(balance.params(shapes.get(id).table(), id));
        if (cardParams != null) {
            merged.putAll(cardParams);
        }
        // The first number the card has: x, then a per-mille (shown as percent), then an amount.
        for (String[] rule : new String[][] {{"x", "x", "pct"}, {"permille", "pct", "pct"}, {"amount", "life", "plain"}}) {
            if (whole(merged.get(rule[0])) != null) {
                return Optional.of(Messages.fill(labels.get("game.ability.grant." + rule[2]), Map.of("name", name, "value", a.values().get(rule[1]))));
            }
        }
        return Optional.of(name);
    }

    /** The label of a part, in the variant's form when there is one (Scudo's name has only the {@code flat} form). */
    private String key(String base, String part, String variant) {
        String own = base + "." + part;
        if (variant != null && italian.containsKey(own + "." + variant)) {
            return own + "." + variant;
        }
        return own;
    }

    private static Long whole(Object value) {
        return value instanceof Number n ? n.longValue() : null;
    }

    private static String tenth(NumberFormat nf, long permille) {
        return nf.format(BigDecimal.valueOf(permille).movePointLeft(1));
    }
}
