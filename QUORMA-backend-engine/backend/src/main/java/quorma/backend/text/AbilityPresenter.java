package quorma.backend.text;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Service;
import quorma.backend.catalogue.CardKind;
import quorma.backend.catalogue.PreferredLocales;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Turns the abilities a snapshot stores (opaque JSON: ids with params, or written expansions) into what the API sends:
 * label keys with resolved values, or the composed sentence. Works from the card's own numbers, per request, in the
 * first language of {@code Accept-Language} that has labels (Italian as the fallback).
 */
@Service
public class AbilityPresenter {

    /** A sentence this short fits the front of the card as it is. */
    static final int SHORT_MAX = 100;

    private static final JsonMapper MAPPER = JsonMapper.builder().build();

    private final LabelService labels;
    private final AbilityCatalogue abilities;
    private final EffectComposer composer;

    public AbilityPresenter(LabelService labels, AbilityCatalogue abilities, EffectComposer composer) {
        this.labels = labels;
        this.abilities = abilities;
        this.composer = composer;
    }

    /** The abilities of a card, in card order; an id that is not a live keyword or Evolution is left out. */
    public List<CardAbility> present(String abilitiesJson, CardKind kind, PreferredLocales locales) {
        if (abilitiesJson == null || abilitiesJson.isBlank()) {
            return List.of();
        }
        String language = language(locales);
        Locale locale = Locale.forLanguageTag(language);
        JsonNode array;
        try {
            array = MAPPER.readTree(abilitiesJson);
        } catch (JacksonException e) {
            throw new IllegalStateException("abilities are not JSON", e);
        }
        List<CardAbility> out = new ArrayList<>();
        for (JsonNode ability : array) {
            if (ability.path("expansions").isArray()) {
                List<JsonNode> expansions = new ArrayList<>();
                ability.get("expansions").forEach(expansions::add);
                String text = composer.compose(expansions, kind, locale).orElse(null);
                String shortText = text != null && text.length() <= SHORT_MAX ? text : null;
                out.add(new CardAbility(null, "written", "game.ability.written.name", null, "game.ability.written.short",
                        null, null, text, shortText, language, asRelated(abilities.relatedToExpansions(listOf(expansions), locale))));
            } else if (ability.path("id").isString()) {
                Map<String, Object> params = params(ability.path("params"));
                abilities.resolve(ability.get("id").asString(), params, locale).ifPresent(a ->
                        out.add(new CardAbility(a.id(), a.kind(), a.nameKey(), a.textKey(), a.shortKey(), a.variant(), a.values(),
                                null, null, null, asRelated(abilities.related(a.id(), params, locale)))));
            }
        }
        return out;
    }

    private static List<Object> listOf(List<JsonNode> expansions) {
        return expansions.stream().map(n -> (Object) MAPPER.convertValue(n, Map.class)).toList();
    }

    private static List<CardAbility> asRelated(List<ResolvedAbility> related) {
        return related.stream().map(a -> new CardAbility(a.id(), a.kind(), a.nameKey(), a.textKey(), a.shortKey(), a.variant(),
                a.values(), null, null, null, List.of())).toList();
    }

    /** The first language asked for that has labels; Italian is always the last candidate. */
    private String language(PreferredLocales locales) {
        for (String tag : locales.candidates()) {
            Optional<Labels> found = labels.find(tag);
            if (found.isPresent()) {
                return found.get().locale();
            }
        }
        return LabelService.FALLBACK_LOCALE;
    }

    private static Map<String, Object> params(JsonNode node) {
        Map<String, Object> out = new LinkedHashMap<>();
        if (node.isObject()) {
            node.propertyNames().forEach(k -> {
                JsonNode v = node.get(k);
                out.put(k, v.isNumber() ? (Object) v.asLong() : v.asString(""));
            });
        }
        return out;
    }
}
