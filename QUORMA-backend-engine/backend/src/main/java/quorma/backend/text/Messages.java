package quorma.backend.text;

import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Fills the {@code {placeholders}} of a label. A placeholder with no value is left as it is, so a gap shows. */
final class Messages {

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{(\\w+)}");

    private Messages() {
    }

    static String fill(String label, Map<String, String> values) {
        Matcher m = PLACEHOLDER.matcher(label);
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            String v = values.get(m.group(1));
            m.appendReplacement(out, Matcher.quoteReplacement(v == null ? m.group() : v));
        }
        return m.appendTail(out).toString();
    }
}
