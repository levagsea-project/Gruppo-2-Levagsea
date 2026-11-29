package quorma.backend.text;

import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;
import java.util.Map;

/**
 * An ability of a card as the API sends it. Two shapes, told apart by {@code kind}:
 * <ul>
 *   <li>{@code keyword} and {@code evolution} (the card names an ability by id): {@code id}, the label keys of its
 *       name, sentence and short form, the {@code values} that fill their {@code {placeholders}} (already formatted)
 *       and {@code variant} when the wording depends on a param. The client takes the text from
 *       {@code GET /labels/{locale}}; {@code text}, {@code shortText} and {@code textLocale} are null.</li>
 *   <li>{@code written} (the card spells the effect out): the sentence is composed here from the same labels, in
 *       {@code textLocale}. {@code text} is null if the effect cannot be described, {@code shortText} is the sentence
 *       when it is short enough for the front of the card. {@code id}, {@code textKey}, {@code variant} and
 *       {@code values} are null.</li>
 * </ul>
 *
 * @param id         the keyword or Evolution id as the card writes it ({@code K_SCUDO}); null for a written ability
 * @param kind       {@code keyword}, {@code evolution} or {@code written}
 * @param nameKey    label of the title ({@code Scudo {x}%} has a placeholder; a written ability's is {@code Effetto})
 * @param textKey    label of the full sentence, null for a written ability
 * @param shortKey   label of the short form for the front of the card; for a written ability, what to show when {@code shortText} is null
 * @param variant    the param value that picks the wording ({@code attacked}, {@code flat}), null if there is one wording
 * @param values     placeholder to text for the labels above, in the number format of the language asked
 * @param text       the composed sentence of a written ability, null otherwise or if it cannot be described
 * @param shortText  the sentence of a written ability when at most 100 characters, null otherwise
 * @param textLocale the language of {@code text} and {@code shortText}; null for a keyword or Evolution
 * @param related    the keywords and Evolutions this ability grants or removes, flat, with this card's values (what a popup
 *                   explains); empty if none, and always empty inside a {@code related} entry
 */
public record CardAbility(String id, String kind, String nameKey, String textKey, String shortKey, String variant,
                          @Schema(nullable = true) Map<String, String> values, String text, String shortText, String textLocale,
                          List<CardAbility> related) {
}
