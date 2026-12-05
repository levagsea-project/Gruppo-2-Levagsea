package quorma.backend.text;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.stereotype.Component;
import quorma.backend.catalogue.CardKind;
import tools.jackson.databind.JsonNode;

/**
 * Writes the sentence of an ability a card spells out as expansions (trigger, effect, target, duration, conditions),
 * the "written" abilities, in the language asked. Every piece of the sentence is a label of {@code GET /labels/{locale}}
 * ({@code game.ability.*}): what is language-neutral (which effect, which target, which clauses share a subject, the
 * order of the groups) is decided here, and what depends on the language (words, verb forms for one or several
 * creatures, connectors, where the subject goes) is the label. A new language is a new set of labels, not new code.
 *
 * <p>The numbers are the card's own, so a card that changes in a new snapshot gets a new sentence by itself. An
 * expansion this class cannot describe makes the whole ability {@link Optional#empty()}: better to say there is no text
 * than to show a wrong one.
 */
@Component
public class EffectComposer {

    private static final String P = "game.ability.";

    /** A target and whether it is several creatures (the verb and the possessive follow). */
    private record Target(String text, boolean plural) {
    }

    private static final Set<String> PLURAL_TARGETS = Set.of("S9", "S10", "S11", "S17", "S20", "S41", "S44");
    private static final Set<String> FIXED_TARGETS = Set.of("S1", "S6", "S7", "S9", "S10", "S11", "S17", "S20", "S41", "S43", "S44");
    private static final Set<String> PICKS = Set.of("S33", "S35", "S37", "S38", "S39", "S40");
    private static final Set<String> PERMANENT_EFFECTS = Set.of("E1", "E2", "E15", "E18", "E28");
    /** Effects whose sentence does not start from the target: they cannot be joined to the clause before. */
    private static final Set<String> WITHOUT_SUBJECT = Set.of("E8", "E9", "E21", "E22", "E35", "E36", "E47", "E49", "E54", "E57", "E64");

    private final LabelService labels;
    private final AbilityCatalogue abilities;

    public EffectComposer(LabelService labels, AbilityCatalogue abilities) {
        this.labels = labels;
        this.abilities = abilities;
    }

    /** The sentence of the expansions of one written ability, or empty if one of them cannot be described. */
    public Optional<String> compose(List<JsonNode> expansions, CardKind kind, Locale locale) {
        return new Run(kind, locale).compose(expansions);
    }

    /** One composition: the labels and the number format of a language. */
    private final class Run {
        final CardKind kind;
        final Locale locale;
        final Map<String, String> L;
        final NumberFormat nf;

        Run(CardKind kind, Locale locale) {
            this.kind = kind;
            this.locale = locale;
            this.L = labels.find(locale.toLanguageTag()).orElseThrow().labels();
            this.nf = NumberFormat.getNumberInstance(locale);
            nf.setGroupingUsed(false);
            nf.setMaximumFractionDigits(3);
        }

        // ---------- helpers ----------
        String label(String key) {
            String v = L.get(P + key);
            if (v == null) {
                throw new IllegalStateException("No label " + P + key);
            }
            return v;
        }

        boolean has(String key) {
            return L.containsKey(P + key);
        }

        String say(String key, String... kv) {
            Map<String, String> values = new HashMap<>();
            for (int i = 0; i < kv.length; i += 2) {
                values.put(kv[i], kv[i + 1]);
            }
            return Messages.fill(label(key), values);
        }

        String number(long n) {
            return nf.format(n);
        }

        String pct(long permille) {
            return nf.format(BigDecimal.valueOf(Math.abs(permille)).movePointLeft(1));
        }

        String capitalize(String s) {
            return s.isEmpty() ? s : s.substring(0, 1).toUpperCase(locale) + s.substring(1);
        }

        /** {@code a, b and c}: the separator and the last connector are labels. */
        String list(List<String> items, String connector) {
            if (items.size() < 2) {
                return String.join("", items);
            }
            String head = String.join(label("list.sep"), items.subList(0, items.size() - 1));
            return say(connector, "head", head, "last", items.get(items.size() - 1));
        }

        static boolean eq(JsonNode n, String value) {
            return n.isString() && n.asString().equals(value);
        }

        static Long num(JsonNode n) {
            return n.isNumber() ? n.asLong() : null;
        }

        /** The label of a form of a sentence: {@code key.one} for one creature, {@code key.many} for several. */
        String form(String key, Target t) {
            return key + (t.plural() ? ".many" : ".one");
        }

        // ---------- targets ----------
        Optional<Target> targetOf(JsonNode x) {
            String id = x.path("target_id").asString("");
            String trigger = x.path("trigger_id").asString("");
            if (id.equals("S2")) {
                boolean attacker = Set.of("T7", "T35", "T39").contains(trigger);
                return Optional.of(new Target(label(attacker ? "target.S2.attacker" : "target.S2.trigger"), false));
            }
            if (id.equals("S27")) {
                if (trigger.equals("T29")) {
                    return Optional.of(new Target(label("target.S27.that"), false));
                }
                return kind == CardKind.EQUIPMENT ? Optional.of(new Target(label("target.S27.bearer"), false)) : Optional.empty();
            }
            if (PICKS.contains(id)) {
                List<String> filters = new ArrayList<>();
                x.path("target_params").path("filters").forEach(f -> filters.add(f.asString("")));
                boolean enemy = filters.contains("enemy") || eq(x.path("target_params").path("from"), "S10");
                boolean own = filters.contains("own") || filters.contains("ally");
                if (!enemy && !own) {
                    return Optional.empty();
                }
                String text = say("target.pick", "side", label(enemy ? "target.enemy" : "target.own"), "pick", label("target.pick." + id));
                if (filters.contains("damaged_this_turn")) {
                    text = say("target.pick.damaged", "target", text);
                }
                return Optional.of(new Target(text, false));
            }
            return FIXED_TARGETS.contains(id) ? Optional.of(new Target(label("target." + id), PLURAL_TARGETS.contains(id))) : Optional.empty();
        }

        // ---------- effects ----------
        /** What the effect says, and whether it is a predicate of the target (then the clause is "target + predicate"). */
        private record Body(String text, boolean predicate) {
        }

        Optional<Body> effect(JsonNode x) {
            JsonNode p = x.path("effect_params");
            String id = x.path("effect_id").asString("");
            String target = x.path("target_id").asString("");
            Long amount = num(p.path("amount"));

            // Effects on the player, the deck or the lane: no creature is their target.
            switch (id) {
                case "E8":
                    return amount != null && target.equals("S31") ? full("effect.E8", "amount", number(amount)) : Optional.empty();
                case "E9":
                    return amount != null && target.equals("S31") ? full("effect.E9", "amount", number(amount)) : Optional.empty();
                case "E35":
                    return full("effect.E35");
                case "E57": {
                    Long count = num(p.path("count"));
                    if (count == null || !target.equals("S31")) {
                        return Optional.empty();
                    }
                    return count == 1 ? full("effect.E57.one") : full("effect.E57.many", "count", number(count));
                }
                case "E36":
                    return eq(p.path("source"), "discard") ? full("effect.E36") : Optional.empty();
                case "E47":
                    return eq(p.path("player"), "avversario") ? full("effect.E47") : Optional.empty();
                case "E49": {
                    Long count = num(x.path("target_params").path("count"));
                    return eq(p.path("position"), "top") && target.equals("S47") && count != null
                            ? full("effect.E49", "count", number(count)) : Optional.empty();
                }
                case "E21": {
                    Long factor = num(p.path("factor"));
                    return factor != null ? full("effect.E21", "factor", "×" + nf.format(BigDecimal.valueOf(factor).movePointLeft(3))) : Optional.empty();
                }
                case "E22": {
                    Long permille = num(p.path("permille"));
                    return permille != null ? full("effect.E22", "pct", pct(permille)) : Optional.empty();
                }
                case "E64": {
                    JsonNode inner = p.path("effect_params");
                    Long permille = num(inner.path("permille"));
                    if (!eq(p.path("effect_id"), "E2") || !eq(inner.path("mode"), "pct_base_def") || permille == null) {
                        return Optional.empty();
                    }
                    return full("effect.E64", "pct", pct(permille));
                }
                default:
                    break;
            }

            Optional<Target> found = targetOf(x);
            if (found.isEmpty()) {
                return Optional.empty();
            }
            Target t = found.get();
            Long permille = num(p.path("permille"));
            switch (id) {
                case "E1":
                    return eq(p.path("mode"), "pct_base_atk") && permille != null ? Optional.of(statChange(t, permille, "atk", p.path("scale_by"))) : Optional.empty();
                case "E2":
                    if (eq(p.path("mode"), "flat") && amount != null) {
                        return predicate(form("effect.E2.flat." + (amount < 0 ? "down" : "up"), t), "amount", number(Math.abs(amount)));
                    }
                    return eq(p.path("mode"), "pct_base_def") && permille != null ? Optional.of(statChange(t, permille, "def", p.path("scale_by"))) : Optional.empty();
                case "E3":
                    return amount != null ? predicate(form("effect.E3", t), "amount", number(amount)) : Optional.empty();
                case "E4":
                    return eq(p.path("value"), "base") ? predicate("effect.E4") : Optional.empty();
                case "E6":
                    return eq(p.path("mode"), "pct_base_def") && permille != null ? predicate(form("effect.E6", t), "pct", pct(permille)) : Optional.empty();
                case "E7":
                    return amount != null ? predicate(form("effect.E7", t), "amount", number(amount)) : Optional.empty();
                case "E10", "E13", "E18", "E52":
                    return predicate(form("effect." + id, t));
                case "E11": {
                    Long def = num(p.path("set_def"));
                    return def != null ? predicate("effect.E11", "def", number(def)) : Optional.empty();
                }
                case "E14": {
                    Optional<String> name = abilities.grantedName(p.path("keyword").asString(""), params(p.path("keyword_params")), locale);
                    return name.isPresent() ? predicate(form("effect.E14", t), "name", name.get()) : Optional.empty();
                }
                case "E15": {
                    Optional<String> name = abilities.grantedName(p.path("keyword").asString(""), Map.of(), locale);
                    return name.isPresent() ? predicate(form("effect.E15", t), "name", name.get()) : Optional.empty();
                }
                case "E16": {
                    Optional<String> name = abilities.grantedName(p.path("evolution_id").asString(""), params(p.path("evolution_params")), locale);
                    return name.isPresent() ? predicate(form("effect.E16", t), "name", name.get()) : Optional.empty();
                }
                case "E23", "E25", "E32", "E34", "E55", "E60", "E63":
                    return predicate("effect." + id);
                case "E28": {
                    Long pctValue = num(p.path("pct"));
                    return eq(p.path("mode"), "reduction_pct") && pctValue != null ? predicate(form("effect.E28", t), "pct", number(pctValue)) : Optional.empty();
                }
                case "E29":
                    return p.path("once").isBoolean() && p.path("once").asBoolean() ? predicate("effect.E29") : Optional.empty();
                case "E51":
                    return permille != null && permille == 0 ? predicate(form("effect.E51", t)) : Optional.empty();
                case "E54": {
                    Long step = num(p.path("step"));
                    return step != null ? Optional.of(new Body(say("effect.E54", "target", t.text(), "step", number(step)), false)) : Optional.empty();
                }
                case "E56": {
                    Long pctValue = num(p.path("pct"));
                    return pctValue != null ? predicate("effect.E56", "pct", number(pctValue)) : Optional.empty();
                }
                default:
                    return Optional.empty();
            }
        }

        Optional<Body> full(String key, String... kv) {
            return Optional.of(new Body(say(key, kv), false));
        }

        Optional<Body> predicate(String key, String... kv) {
            return Optional.of(new Body(say(key, kv), true));
        }

        Body statChange(Target t, long permille, String stat, JsonNode scaleBy) {
            String scale = scaleBy.isString() && has("scale." + scaleBy.asString()) ? label("scale." + scaleBy.asString()) : "";
            return new Body(say(form("effect.E" + (stat.equals("atk") ? "1.atk" : "2.def") + (permille >= 0 ? ".up" : ".down"), t),
                    "pct", pct(permille), "scale", scale), true);
        }

        Map<String, Object> params(JsonNode node) {
            Map<String, Object> out = new LinkedHashMap<>();
            if (node.isObject()) {
                node.propertyNames().forEach(k -> {
                    JsonNode v = node.get(k);
                    out.put(k, v.isNumber() ? (Object) v.asLong() : v.asString(""));
                });
            }
            return out;
        }

        // ---------- when ----------
        /** The event after "When", or a whole moment sentence; both null when there is none (a static effect). */
        private record Trigger(String event, String moment) {
        }

        Optional<Trigger> trigger(String id, JsonNode params) {
            if (id.isEmpty() || Set.of("T0", "T4", "T23", "T34").contains(id)) {
                return Optional.of(new Trigger(null, null));
            }
            switch (id) {
                case "T2":
                    if (eq(params.path("phase"), "Ciclo 1")) {
                        return Optional.of(new Trigger(null, label("moment.T2.cycle_1")));
                    }
                    return eq(params.path("phase"), "Valutazione") ? Optional.of(new Trigger(null, label("moment.T2.valuation"))) : Optional.empty();
                case "T26":
                    return Optional.of(new Trigger(null, label("moment.T26")));
                case "T8":
                    return eq(params.path("attacker"), "opponent") && eq(params.path("target_scope"), "self_or_adjacent")
                            ? Optional.of(new Trigger(label("trigger.T8"), null)) : Optional.empty();
                case "T13":
                    return eq(params.path("source"), "combattimento") ? Optional.of(new Trigger(label("trigger.T13"), null)) : Optional.empty();
                case "T15":
                    return eq(params.path("source"), "ally") ? Optional.of(new Trigger(label("trigger.T15"), null)) : Optional.empty();
                case "T20", "T21":
                    return Optional.of(new Trigger(label("trigger." + id + (kind == CardKind.EQUIPMENT ? ".bearer" : "")), null));
                case "T29":
                    return Optional.of(new Trigger(label("trigger.T29" + (kind == CardKind.SPELL ? ".spell" : "")), null));
                case "T6", "T7", "T10", "T12", "T19", "T22", "T25", "T35", "T39":
                    return Optional.of(new Trigger(label("trigger." + id), null));
                default:
                    return Optional.empty();
            }
        }

        Optional<String> condition(JsonNode c) {
            String id = c.path("id").asString("");
            JsonNode params = c.path("params");
            if (id.equals("C1")) {
                return Optional.of(label("condition.C1"));
            }
            if (id.equals("C26") && num(params.path("max")) != null && num(params.path("max")) == 0) {
                return Optional.of(label("condition.C26.none"));
            }
            if (id.equals("C9")) {
                JsonNode hands = params.path("hand_type");
                List<String> names = new ArrayList<>();
                if (hands.isArray()) {
                    hands.forEach(h -> names.add(handName(h.asString(""))));
                } else if (hands.isString()) {
                    names.add(handName(hands.asString()));
                }
                return names.isEmpty() ? Optional.empty() : Optional.of(say("condition.C9", "hands", list(names, "list.or")));
            }
            return Optional.empty();
        }

        /** The data writes a hand by its Italian name; shown with the label of the language asked. */
        String handName(String italianName) {
            Map<String, String> it = labels.find(LabelService.FALLBACK_LOCALE).orElseThrow().labels();
            return it.entrySet().stream()
                    .filter(e -> e.getKey().startsWith("game.hand_type.") && e.getValue().equals(italianName))
                    .map(e -> L.get(e.getKey())).findFirst().orElse(italianName);
        }

        /** The "when" part of a sentence, and whether it says "the first time that". */
        private record When(String text, boolean firstTime) {
        }

        Optional<When> when(JsonNode x) {
            boolean evolution = eq(x.path("trigger_id"), "T_EVO");
            String id = evolution ? x.path("trigger_params").path("trigger_id").asString("") : x.path("trigger_id").asString("");
            JsonNode params = evolution ? x.path("trigger_params").path("trigger_params") : x.path("trigger_params");
            Optional<Trigger> parts = trigger(id, params);
            if (parts.isEmpty()) {
                return Optional.empty();
            }
            Trigger tr = parts.get();
            boolean once = !evolution && x.path("max_triggers").isNumber() && x.path("max_triggers").asLong() == 1;
            boolean firstTime = tr.moment() == null && tr.event() != null && once;
            String when = tr.moment() != null ? tr.moment()
                    : tr.event() != null ? say(firstTime ? "when.once" : "when.event", "event", tr.event()) : "";

            List<String> conditions = new ArrayList<>();
            for (JsonNode c : x.path("conditions")) {
                Optional<String> text = condition(c);
                if (text.isEmpty()) {
                    return Optional.empty();
                }
                conditions.add(text.get());
            }
            if (!conditions.isEmpty()) {
                String text = list(conditions, "list.and");
                when = when.isEmpty() ? capitalize(text) : say("when.condition", "when", when, "condition", text);
            }
            return Optional.of(new When(evolution ? say("when.evolution", "when", when) : when, firstTime));
        }

        // ---------- duration and limits ----------
        String duration(JsonNode x) {
            String id = x.path("duration").asString("");
            String trigger = x.path("trigger_id").asString("");
            // A static effect with a condition holds only while the condition is true: it is not "permanent" for the player.
            boolean conditional = (trigger.isEmpty() || trigger.equals("T0")) && x.path("conditions").size() > 0;
            if (id.equals("D_Permanente")) {
                return PERMANENT_EFFECTS.contains(x.path("effect_id").asString("")) && !conditional ? label("duration.permanent") : "";
            }
            return has("duration." + id) ? label("duration." + id) : "";
        }

        String suffix(JsonNode x, boolean firstTime) {
            long maxTriggers = x.path("max_triggers").asLong(0);
            boolean perTurnFlag = x.path("once_per_turn").asBoolean(false) && maxTriggers == 0;
            String perTurn = perTurnFlag ? label("suffix.per_turn") : "";
            long stacks = x.path("max_stacks").asLong(0);
            if (stacks != 0) {
                return perTurn + say("suffix.max_stacks", "count", number(stacks));
            }
            if (maxTriggers == 1 && !firstTime && !eq(x.path("trigger_id"), "T_EVO")) {
                return label("suffix.once");
            }
            return perTurn;
        }

        // ---------- the sentence ----------
        private static final class Group {
            final String when;
            final List<String> clauses = new ArrayList<>();

            Group(String when) {
                this.when = when;
            }
        }

        Optional<String> compose(List<JsonNode> expansions) {
            List<Group> groups = new ArrayList<>();
            Map<String, List<String>> removed = new HashMap<>(); // several keywords taken from the same targets become one list
            String lastSubject = null;

            for (JsonNode x : expansions) {
                Optional<When> w = when(x);
                if (w.isEmpty()) {
                    return Optional.empty();
                }
                Optional<Body> b = effect(x);
                if (b.isEmpty()) {
                    return Optional.empty();
                }
                String when = w.get().text();
                String effectId = x.path("effect_id").asString("");
                Body body = b.get();
                Optional<Target> target = WITHOUT_SUBJECT.contains(effectId) ? Optional.empty() : targetOf(x);
                String tail = duration(x) + suffix(x, w.get().firstTime());
                String clause = body.predicate() ? say("clause", "target", target.orElseThrow().text(), "predicate", body.text() + tail) : body.text() + tail;

                Group previous = groups.isEmpty() ? null : groups.get(groups.size() - 1);
                if (effectId.equals("E15")) {
                    String key = when + "|" + x.path("target_id").asString("") + "|" + x.path("duration").asString("");
                    Optional<String> name = abilities.grantedName(x.path("effect_params").path("keyword").asString(""), Map.of(), locale);
                    List<String> names = removed.get(key);
                    if (names != null && name.isPresent() && previous != null && previous.when.equals(when)) {
                        names.add(name.get());
                        Target t = targetOf(x).orElseThrow();
                        previous.clauses.set(previous.clauses.size() - 1, say("clause", "target", t.text(),
                                "predicate", say(form("effect.E15", t), "name", list(names, "list.and")) + duration(x)));
                        continue;
                    }
                    name.ifPresent(n -> removed.put(key, new ArrayList<>(List.of(n))));
                } else {
                    removed.clear();
                }

                // Same subject as the clause before: "the bearer gets X and loses Y", the subject not repeated.
                String subject = target.map(Target::text).orElse(null);
                if (previous != null && previous.when.equals(when)) {
                    if (subject != null && subject.equals(lastSubject) && body.predicate() && !effectId.equals("E15")) {
                        int last = previous.clauses.size() - 1;
                        previous.clauses.set(last, say("join", "first", previous.clauses.get(last), "next", body.text() + tail));
                    } else {
                        previous.clauses.add(clause);
                    }
                } else {
                    Group g = new Group(when);
                    g.clauses.add(clause);
                    groups.add(g);
                }
                lastSubject = subject;
            }

            String sentence = null;
            for (Group g : groups) {
                String text = String.join(label("clause.sep"), g.clauses);
                String one = g.when.isEmpty() ? say("group.bare", "text", capitalize(text)) : say("group", "when", g.when, "text", text);
                sentence = sentence == null ? one : say("group.join", "first", sentence, "next", one);
            }
            return Optional.ofNullable(sentence);
        }
    }
}
