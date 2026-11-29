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
 * @param suitSynergies   the public numbers of each suit synergy, by id ({@code VINCOLO_3}), as the data writes them
 */
public record Glossary(String revision, String rulesetVersion, long startingLife, long mitigationFloorPermille,
                       Map<String, Long> subfactionAdvantage, List<HandType> handTypes, List<ResolvedAbility> keywords,
                       List<ResolvedAbility> evolutions, Map<String, Map<String, Object>> suitSynergies) {

    /**
     * @param code               the engine's code, as the match log writes it ({@code FULL_HOUSE})
     * @param labelKey           label of the name
     * @param multiplierPermille the spill multiplier, 1800 = ×1.8
     * @param multiplier         the same, ready to show ({@code ×1,8})
     */
    public record HandType(String code, String labelKey, long multiplierPermille, String multiplier) {
    }

    Glossary withRevision(String revision) {
        return new Glossary(revision, rulesetVersion, startingLife, mitigationFloorPermille, subfactionAdvantage, handTypes,
                keywords, evolutions, suitSynergies);
    }
}
