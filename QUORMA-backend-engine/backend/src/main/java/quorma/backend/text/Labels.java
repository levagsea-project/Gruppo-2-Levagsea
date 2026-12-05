package quorma.backend.text;

import java.util.Map;

/**
 * The labels of one language, as the API serves them.
 *
 * @param locale   the language of the labels (a key a language lacks is the Italian text)
 * @param revision a short hash of the content: changes when any text does, so a client can tell it is out of date
 * @param labels   flat map {@code "dotted.key": "text with {placeholders}"}
 */
public record Labels(String locale, String revision, Map<String, String> labels) {
}
