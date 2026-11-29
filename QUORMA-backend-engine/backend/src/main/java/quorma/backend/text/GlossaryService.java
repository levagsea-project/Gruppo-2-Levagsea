package quorma.backend.text;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/** Builds the {@link Glossary} from the public balance. The data only changes with a build, so each number format is built once. */
@Service
public class GlossaryService {

    private final PublicBalance balance;
    private final AbilityCatalogue abilities;
    private final Map<String, Glossary> cache = new ConcurrentHashMap<>();

    /** What synergies.json says about a synergy: only its identity, the numbers are the public balance's. */
    private record SynergyShape(String suit, int tier, List<String> replaces) {
    }

    private final Map<String, SynergyShape> structure = new LinkedHashMap<>();

    public GlossaryService(PublicBalance balance, AbilityCatalogue abilities) {
        this.balance = balance;
        this.abilities = abilities;
        try (InputStream in = new ClassPathResource("game-data/synergies.json").getInputStream()) {
            JsonMapper.builder().build().readValue(in, new TypeReference<LinkedHashMap<String, Map<String, Object>>>() { })
                    .forEach((id, s) -> {
                        if (!id.startsWith("_")) {
                            List<String> replaces = new ArrayList<>();
                            if (s.get("replaces") instanceof List<?> l) {
                                l.forEach(r -> replaces.add(String.valueOf(r)));
                            }
                            structure.put(id, new SynergyShape(String.valueOf(s.get("suit")).toUpperCase(Locale.ROOT),
                                    ((Number) s.get("tier")).intValue(), replaces));
                        }
                    });
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** A per-mille is shown as a percent ({@code permille} becomes {@code pct}, {@code def_permille} {@code def_pct}), a factor as a decimal. */
    private static Map<String, String> synergyValues(NumberFormat nf, Map<String, Object> raw) {
        Map<String, String> out = new LinkedHashMap<>();
        raw.forEach((key, v) -> {
            if (!(v instanceof Number n)) {
                return;
            }
            BigDecimal value = BigDecimal.valueOf(n.longValue());
            if (key.equals("permille")) {
                out.put("pct", nf.format(value.movePointLeft(1)));
            } else if (key.endsWith("_permille")) {
                out.put(key.substring(0, key.length() - "_permille".length()) + "_pct", nf.format(value.movePointLeft(1)));
            } else if (key.equals("factor")) {
                out.put("factor", nf.format(value.movePointLeft(3)));
            } else {
                out.put(key, nf.format(n.longValue()));
            }
        });
        return out;
    }

    /** The glossary with numbers in the format of {@code locale} (a language tag such as {@code it}). */
    public Glossary glossary(Locale locale) {
        return cache.computeIfAbsent(locale.toLanguageTag(), tag -> build(locale));
    }

    @SuppressWarnings("unchecked")
    private Glossary build(Locale locale) {
        NumberFormat nf = NumberFormat.getNumberInstance(locale);
        nf.setGroupingUsed(false);
        nf.setMaximumFractionDigits(3);

        Map<String, Object> globals = balance.section("globals");
        List<Glossary.HandType> hands = new ArrayList<>();
        balance.section("hand_multipliers_permille").forEach((code, v) -> {
            long permille = ((Number) v).longValue();
            hands.add(new Glossary.HandType(code, "game.hand_type." + code.toLowerCase(Locale.ROOT), permille,
                    "×" + nf.format(BigDecimal.valueOf(permille).movePointLeft(3))));
        });
        Map<String, Long> advantage = new LinkedHashMap<>();
        balance.section("subfaction_advantage_permille").forEach((k, v) -> advantage.put(k, ((Number) v).longValue()));
        List<Glossary.SuitSynergy> synergies = new ArrayList<>();
        Map<String, Object> synergyValues = balance.section("synergies");
        structure.forEach((id, s) -> synergies.add(new Glossary.SuitSynergy(id, s.suit(), s.tier(), s.replaces(),
                "game.synergy." + id + ".text", synergyValues(nf, (Map<String, Object>) synergyValues.getOrDefault(id, Map.of())))));

        List<ResolvedAbility> keywords = new ArrayList<>();
        List<ResolvedAbility> evolutions = new ArrayList<>();
        for (String id : abilities.ids()) {
            ResolvedAbility a = abilities.defaults(id, locale);
            (a.kind().equals("keyword") ? keywords : evolutions).add(a);
        }
        Glossary g = new Glossary("", String.valueOf(balance.rulesetVersion()), ((Number) globals.get("starting_life")).longValue(),
                ((Number) globals.get("mitigation_floor_permille")).longValue(), advantage, hands, keywords, evolutions, synergies);
        return g.withRevision(hash(g.toString()));
    }

    private static String hash(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))).substring(0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
