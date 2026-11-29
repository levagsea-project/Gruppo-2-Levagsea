package quorma.backend.text;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.PathMatchingResourcePatternResolver;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * The player-facing labels ({@code data/labels/<locale>.json}, copied into the jar at build time), merged over Italian.
 * Read once at startup: the files only change with a new build.
 */
@Service
public class LabelService {

    public static final String FALLBACK_LOCALE = "it";

    private final Map<String, Labels> byLocale = new LinkedHashMap<>();

    public LabelService() {
        JsonMapper mapper = JsonMapper.builder().build();
        Map<String, Map<String, String>> raw = new TreeMap<>();
        try {
            for (Resource r : new PathMatchingResourcePatternResolver().getResources("classpath:labels/*.json")) {
                String name = r.getFilename();
                try (InputStream in = r.getInputStream()) {
                    raw.put(name.substring(0, name.length() - ".json".length()).toLowerCase(Locale.ROOT),
                            mapper.readValue(in, new TypeReference<Map<String, String>>() { }));
                }
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        Map<String, String> italian = raw.get(FALLBACK_LOCALE);
        if (italian == null) {
            throw new IllegalStateException("labels/" + FALLBACK_LOCALE + ".json is missing from the classpath");
        }
        raw.forEach((locale, own) -> {
            Map<String, String> merged = new LinkedHashMap<>(italian);
            merged.putAll(own);
            byLocale.put(locale, new Labels(locale, revision(merged), Map.copyOf(merged)));
        });
    }

    /**
     * The labels of a language tag ({@code en}, {@code en-US}: the region is dropped when the exact tag has no file),
     * or empty if the language is unknown.
     */
    public Optional<Labels> find(String tag) {
        String t = tag.toLowerCase(Locale.ROOT);
        Labels labels = byLocale.get(t);
        if (labels == null && t.indexOf('-') > 0) {
            labels = byLocale.get(t.substring(0, t.indexOf('-')));
        }
        return Optional.ofNullable(labels);
    }

    private static String revision(Map<String, String> labels) {
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            new TreeMap<>(labels).forEach((k, v) -> {
                sha.update(k.getBytes(StandardCharsets.UTF_8));
                sha.update((byte) 0);
                sha.update(v.getBytes(StandardCharsets.UTF_8));
                sha.update((byte) 0);
            });
            return HexFormat.of().formatHex(sha.digest()).substring(0, 16);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
