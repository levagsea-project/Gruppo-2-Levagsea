package quorma.backend.text;

import java.util.List;
import java.util.Map;

/**
 * The game's vocabulary with the public numbers, resolved. Texts are labels of {@code GET /labels/{locale}}; the numbers
 * are the defaults of {@code balance.json} (a card may write its own).
 *
 * @param revision        a short hash of the content (changes with any number, key or number format)
 * @param rulesetVersion  the ruleset the numbers are for
 * @param startingLife    life of each player at the start of a match
 * @param mitigationFloorPermille damage reductions multiply but never go below this (700 = at most 30% in total)
 * @param subfactionAdvantage     the attack modifiers of the subfaction matrix, per-mille ({@code strong}, {@code weak})
 * @param handTypes       the poker hands with their spill multiplier
 * @param keywords        every live keyword with its default values
 * @param evolutions      every live Evolution with its default values
 * @param suitSynergies   the twelve suit synergies in order, each with the label of its sentence and its values
 */
public record Glossary(String revision, String rulesetVersion, long startingLife, long mitigationFloorPermille,
                       Map<String, Long> subfactionAdvantage, List<HandType> handTypes, List<ResolvedAbility> keywords,
                       List<ResolvedAbility> evolutions, List<SuitSynergy> suitSynergies) {

    /**
     * @param code               the engine's code, as the match log writes it ({@code FULL_HOUSE})
     * @param labelKey           label of the name
     * @param multiplierPermille the spill multiplier, 1800 = ×1.8
     * @param multiplier         the same, ready to show ({@code ×1,8})
     */
    public record HandType(String code, String labelKey, long multiplierPermille, String multiplier) {
    }

    /**
     * A suit synergy (ruleset 7.4): {@code suit} and {@code tier} are the identity ({@code VINCOLO} 3: the name is the
     * label of the suit and the tier), {@code replaces} the synergies that stop applying while it is active.
     *
     * @param id       {@code VINCOLO_3}
     * @param textKey  label {@code game.synergy.<id>.text} with {@code {placeholders}}
     * @param values   placeholder to text in the number format of the language ({@code atk} 600, {@code factor} 1,1,
     *                 {@code def_pct} 90: a per-mille is shown as a percent)
     */
    public record SuitSynergy(String id, String suit, int tier, List<String> replaces, String textKey, Map<String, String> values) {
    }

    Glossary withRevision(String revision) {
        return new Glossary(revision, rulesetVersion, startingLife, mitigationFloorPermille, subfactionAdvantage, handTypes,
                keywords, evolutions, suitSynergies);
    }
}
