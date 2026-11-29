package quorma.backend.text;

import java.util.Map;

/**
 * A keyword or Evolution of a card with its values worked out, as the API sends it: language-neutral keys of the
 * labels endpoint plus the text of the placeholders. A client shows {@code labels[textKey]} with each {@code {name}}
 * replaced by {@code values[name]}; it never works a number out.
 *
 * @param id      the ability id as the card writes it ({@code K_SCUDO}, {@code EVO_CRESCITA})
 * @param kind    {@code keyword} or {@code evolution}
 * @param nameKey label of the name ({@code Scudo {x}%} has a placeholder too)
 * @param textKey label of the full sentence
 * @param shortKey label of the short version for the front of the card
 * @param variant the value of the param that picks the wording ({@code attacked}, {@code flat}...), null if the ability has one wording
 * @param resolutionClass {@code C}, {@code T} or {@code R} for a keyword (how its effect resolves: continuous, triggered,
 *                        replacement), null for an Evolution; its name and rule are the labels {@code game.resolution_class.<C>.name|text}
 * @param values  placeholder name to text, already in the format of the language asked ({@code 15}, {@code ×1,2}, {@code A})
 */
public record ResolvedAbility(String id, String kind, String nameKey, String textKey, String shortKey, String variant,
                              String resolutionClass, Map<String, String> values) {
}
