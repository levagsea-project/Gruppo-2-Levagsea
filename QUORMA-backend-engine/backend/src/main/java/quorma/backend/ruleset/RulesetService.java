package quorma.backend.ruleset;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Service;

/**
 * The active ruleset: the highest {@code docs/rules/regolamento-v<version>.md}, copied into the jar at build time and
 * parsed once at startup. Until the first release a new file is a new version; after it, every version stays immutable
 * ({@code docs/rules/VERSIONING.md}).
 */
@Service
public class RulesetService {

    private static final Pattern NAME = Pattern.compile("regolamento-v(.+)\\.md$");

    private final Ruleset active;

    public RulesetService() {
        this.active = load();
    }

    public Ruleset active() {
        return active;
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

    private static Ruleset load() {
        try {
            Resource best = null;
            String bestVersion = null;
            for (Resource r : new PathMatchingResourcePatternResolver().getResources("classpath:ruleset/regolamento-v*.md")) {
                Matcher m = NAME.matcher(r.getFilename());
                if (m.find() && (bestVersion == null || VERSION_ORDER.compare(m.group(1), bestVersion) > 0)) {
                    best = r;
                    bestVersion = m.group(1);
                }
            }
            if (best == null) {
                throw new IllegalStateException("no ruleset/regolamento-v*.md on the classpath");
            }
            String markdown = new String(best.getInputStream().readAllBytes(), StandardCharsets.UTF_8).replace("\r\n", "\n");
            return RulesetParser.parse(bestVersion, sha256(markdown), markdown);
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
        return active.sections().stream().flatMap(s -> s.rules().stream()).toList();
    }
}
