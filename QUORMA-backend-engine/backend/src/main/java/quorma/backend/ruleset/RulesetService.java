package quorma.backend.ruleset;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Service;
import quorma.backend.catalogue.PreferredLocales;

/**
 * The active ruleset: the highest {@code docs/rules/regolamento-v<version>.md} (Italian, the text that applies), with
 * its translations of the same version ({@code rulebook-v<version>.md}, English), copied into the jar at build time and
 * parsed once at startup. A translation of another version is never served: a stale English file is skipped, and that
 * language falls back to Italian. Until the first release a new file is a new version; after it, every version stays
 * immutable ({@code docs/rules/VERSIONING.md}).
 */
@Service
public class RulesetService {

    /** File name prefix of each language's rulebook; Italian is the one that decides the active version. */
    private static final Map<String, String> FILE_PREFIX = Map.of("it", "regolamento", "en", "rulebook");
    private static final String ITALIAN = "it";

    private final Map<String, Ruleset> byLocale;

    public RulesetService() {
        this.byLocale = load();
    }

    /** The Italian ruleset: the text that applies. */
    public Ruleset active() {
        return byLocale.get(ITALIAN);
    }

    /** The ruleset in the first language of {@code locales} that has a translation of the active version, else Italian. */
    public Ruleset active(PreferredLocales locales) {
        return locales.candidates().stream().map(byLocale::get).filter(Objects::nonNull).findFirst().orElse(active());
    }

    /** {@code 1.0-alpha < 1.0 < 1.1 < 2.0}: a pre-release sorts before its release. */
    static final Comparator<String> VERSION_ORDER = (a, b) -> {
        String[] pa = a.split("-", 2);
        String[] pb = b.split("-", 2);
        String[] na = pa[0].split("\\.");
        String[] nb = pb[0].split("\\.");
        for (int i = 0; i < Math.max(na.length, nb.length); i++) {
            int c = Integer.compare(i < na.length ? number(na[i]) : 0, i < nb.length ? number(nb[i]) : 0);
            if (c != 0) {
                return c;
            }
        }
        if (pa.length == pb.length) {
            return pa.length == 1 ? 0 : pa[1].compareTo(pb[1]);
        }
        return pa.length == 1 ? 1 : -1;
    };

    private static int number(String s) {
        return s.chars().allMatch(Character::isDigit) && !s.isEmpty() ? Integer.parseInt(s) : 0;
    }

    private static Map<String, Ruleset> load() {
        try {
            Map<String, Map<String, Resource>> files = new HashMap<>();
            for (Map.Entry<String, String> e : FILE_PREFIX.entrySet()) {
                Pattern name = Pattern.compile(Pattern.quote(e.getValue()) + "-v(.+)\\.md$");
                Map<String, Resource> versions = new HashMap<>();
                for (Resource r : new PathMatchingResourcePatternResolver().getResources("classpath:ruleset/" + e.getValue() + "-v*.md")) {
                    Matcher m = name.matcher(r.getFilename());
                    if (m.find()) {
                        versions.put(m.group(1), r);
                    }
                }
                files.put(e.getKey(), versions);
            }
            String version = files.get(ITALIAN).keySet().stream().max(VERSION_ORDER)
                    .orElseThrow(() -> new IllegalStateException("no ruleset/regolamento-v*.md on the classpath"));
            Map<String, Ruleset> out = new HashMap<>();
            for (Map.Entry<String, Map<String, Resource>> e : files.entrySet()) {
                Resource r = e.getValue().get(version);
                if (r != null) {
                    String markdown = new String(r.getInputStream().readAllBytes(), StandardCharsets.UTF_8).replace("\r\n", "\n");
                    out.put(e.getKey(), RulesetParser.parse(version, sha256(markdown), markdown, e.getKey()));
                }
            }
            return Map.copyOf(out);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static String sha256(String text) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Every rule of the active ruleset in reading order, whatever its section. */
    public List<Ruleset.Rule> rules() {
        return active().sections().stream().flatMap(s -> s.rules().stream()).toList();
    }
}
