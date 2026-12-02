package quorma.gameengine.turn;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static quorma.gameengine.testkit.Attacks.hit;
import static quorma.gameengine.testkit.Evaluators.evaluation;
import static quorma.gameengine.testkit.Evaluators.hand;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import quorma.gameengine.data.ConditionDef;
import quorma.gameengine.data.ExpansionDef;
import quorma.gameengine.data.ResClass;
import quorma.gameengine.data.Value;
import quorma.gameengine.effects.AbilityBinder;
import quorma.gameengine.hand.HandCard;
import quorma.gameengine.hand.HandEvaluator;
import quorma.gameengine.hand.HandResult;
import quorma.gameengine.hand.HandType;
import quorma.gameengine.hand.Suit;
import quorma.gameengine.log.MatchEvent;
import quorma.gameengine.log.MatchEvent.AttackResolved;
import quorma.gameengine.log.MatchEvent.EffectResolved;
import quorma.gameengine.model.InlineEffect;
import quorma.gameengine.model.MatchState;
import quorma.gameengine.model.PlayerState;
import quorma.gameengine.model.Side;
import quorma.gameengine.model.Subfaction;
import quorma.gameengine.testkit.Boards;
import quorma.gameengine.testkit.TurnResolvers;

/**
 * Two readings of the base set confirmed as they are: in Cycle 1 every "quando attacca" (T6) resolves before the
 * simultaneous blows, so one attacker's bonus is in force for every blow of the cycle (ruleset 9.4); and a hand
 * substitution (E30, E32) is optional, used only when it gives a better hand, with its C9 condition read on the hand
 * that results (ruleset 7.3). A is Adattati (Resistenza Umana), B is SEKTAC (Potenze Artificiali).
 */
class ConfirmedReadingsTest {

    // ---- Cycle 1: T6 before the simultaneous blows

    @Test
    void aBonusFromOneAttackerIsInForceForEveryBlowOfCycle1() {
        // A's lane 1, when it attacks, gives +1000 ATK to its adjacent ally in the lowest lane (lane 2). Both attack
        // in Cycle 1: the bonus resolves before any blow, so lane 2 hits with 1000 + 1000.
        PlayerState a = Boards.side(Subfaction.ADATTATI, 12000, "1:4V(1000/9000) 2:5F(1000/9000)");
        Boards.give(a, 1, new InlineEffect(List.of(new ExpansionDef("T6", Map.of(), "E1",
                Map.of("mode", new Value.StrV("flat"), "amount", new Value.IntV(1000)), "S7", Map.of(),
                "D_FinoAllaFineDelTurno", List.of(), ResClass.T))));
        MatchState state = Boards.match(a, Boards.side(Subfaction.SEKTAC, 12000, "1:9F(100/9000) 2:6S(100/9000)"));
        List<MatchEvent> log = new ArrayList<>();
        TurnResolvers.noEvaluation().cycle1(state,
                evaluation(hand(HandType.HIGH_CARD, 3), 1000, hand(HandType.HIGH_CARD, 3), 1000),
                List.of(hit(Side.A, 1, 1), hit(Side.A, 2, 2)), log);

        int bonus = -1;
        int firstBlow = -1;
        for (int i = 0; i < log.size(); i++) {
            if (bonus < 0 && log.get(i) instanceof EffectResolved) {
                bonus = i;
            }
            if (firstBlow < 0 && log.get(i) instanceof AttackResolved) {
                firstBlow = i;
            }
        }
        assertTrue(bonus >= 0 && bonus < firstBlow, "the T6 bonus resolves before the first blow: " + log);
        AttackResolved lane2 = log.stream().filter(e -> e instanceof AttackResolved r && r.attack().attackerLane() == 2)
                .map(e -> (AttackResolved) e).findFirst().orElseThrow();
        assertEquals(2000, lane2.atk());
    }

    // ---- E30 / E32: optional, read on the resulting hand

    private static final AbilityBinder BINDER = new AbilityBinder(TurnResolvers.RULES);

    private static InlineEffect rankEffect(String effectId, String rank, ConditionDef... conditions) {
        return new InlineEffect(List.of(new ExpansionDef("T0", Map.of(), effectId, Map.of("rank", new Value.StrV(rank)),
                "S1", Map.of(), "D_FincheSorgenteInGioco", List.of(conditions), ResClass.C)));
    }

    /** A's best hand with the 5F in lane 2 given {@code ability}; A has 5V, 5F, 9S. */
    private static HandResult bestOfA(InlineEffect ability) {
        PlayerState a = Boards.side(Subfaction.ADATTATI, 12000, "1:5V(1000/3000) 2:5F(1000/3000) 3:9S(1000/3000)");
        Boards.give(a, 2, ability);
        MatchState state = Boards.match(a, Boards.side(Subfaction.SEKTAC, 12000, "1:2T(100/3000)"));
        return Hands.best(new Board(BINDER, state, null, 0), Side.A, Set.of(), HandEvaluator::evaluate,
                HandEvaluator::compare);
    }

    private static HandResult ranks(int rank1, int rank2, int rank3) {
        return HandEvaluator.evaluate(List.of(new HandCard(1, rank1, Suit.VINCOLO), new HandCard(2, rank2, Suit.FRATTURA),
                new HandCard(3, rank3, Suit.SPIRA)));
    }

    @Test
    void aReplacementThatWouldMakeTheHandWorseIsNotUsed() {
        // E32 would make the 5F a 2: 5, 2, 9 is a high card, worse than the pair of 5s, so the 5F stays a 5.
        assertEquals(ranks(5, 5, 9), bestOfA(rankEffect("E32", "2")));
    }

    @Test
    void aSubstitutionThatMakesTheHandBetterIsUsed() {
        // E30 lets the 5F count as a 9: a pair of 9s beats the pair of 5s.
        assertEquals(ranks(5, 9, 9), bestOfA(rankEffect("E30", "9")));
    }

    @Test
    void aC9ConditionIsReadOnTheHandThatResults() {
        // The same E30, allowed only for Tris: the pair of 9s it would make is not a Tris, so it is not used.
        ConditionDef onlyTris = new ConditionDef("C9", Map.of("hand_type", new Value.StrV("Tris")));
        assertEquals(ranks(5, 5, 9), bestOfA(rankEffect("E30", "9", onlyTris)));
    }
}
