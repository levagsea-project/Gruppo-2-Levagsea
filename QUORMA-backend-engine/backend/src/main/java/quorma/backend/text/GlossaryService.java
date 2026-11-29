package quorma.backend.text;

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
import org.springframework.stereotype.Service;

/** Builds the {@link Glossary} from the public balance. The data only changes with a build, so each number format is built once. */
@Service
public class GlossaryService {

    private final PublicBalance balance;
    private final AbilityCatalogue abilities;
    private final Map<String, Glossary> cache = new ConcurrentHashMap<>();

    public GlossaryService(PublicBalance balance, AbilityCatalogue abilities) {
        this.balance = balance;
        this.abilities = abilities;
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
        Map<String, Map<String, Object>> synergies = new LinkedHashMap<>();
        balance.section("synergies").forEach((id, v) -> synergies.put(id, (Map<String, Object>) v));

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
