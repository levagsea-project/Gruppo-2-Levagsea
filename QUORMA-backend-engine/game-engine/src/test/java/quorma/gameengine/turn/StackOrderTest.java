package quorma.gameengine.turn;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static quorma.gameengine.testkit.Attacks.hit;
import static quorma.gameengine.testkit.Evaluators.evaluation;
import static quorma.gameengine.testkit.Evaluators.hand;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import quorma.gameengine.data.ExpansionDef;
import quorma.gameengine.data.ResClass;
import quorma.gameengine.data.Value;
import quorma.gameengine.hand.HandType;
import quorma.gameengine.log.MatchEvent;
import quorma.gameengine.log.MatchEvent.EffectResolved;
import quorma.gameengine.model.InlineEffect;
import quorma.gameengine.model.MatchState;
import quorma.gameengine.model.Side;
import quorma.gameengine.model.Subfaction;
import quorma.gameengine.testkit.Boards;
import quorma.gameengine.testkit.TurnResolvers;

/**
 * What the blows of a cycle set off (destructions, damage, survivors) enters one stack in ruleset 12.3 order:
 * Potenze Artificiali first, lane order, and a creature's abilities in the order they are written, whatever event
 * set each off. The stack is LIFO, so what enters last resolves first. A is Adattati (Resistenza Umana), B is
 * SEKTAC (Potenze Artificiali). Each ability below adds a little ATK to its own creature, so its log line shows when
 * it resolved.
 */
class StackOrderTest {

    private final TurnResolver resolver = TurnResolvers.noEvaluation();
    private final Evaluation highCards = evaluation(hand(HandType.HIGH_CARD, 3), 1000, hand(HandType.HIGH_CARD, 3), 1000);

    /** An ability written on the card: on {@code trigger}, its creature gains {@code amount} ATK. */
    private static InlineEffect grows(String trigger, int amount) {
        return new InlineEffect(List.of(new ExpansionDef(trigger, Map.of(), "E1",
                Map.of("mode", new Value.StrV("flat"), "amount", new Value.IntV(amount)), "S1", Map.of(),
                "D_Permanente", List.of(), ResClass.T)));
    }

    private List<MatchEvent> cycle1(MatchState state) {
        List<MatchEvent> log = new ArrayList<>();
        resolver.cycle1(state, highCards, List.of(hit(Side.A, 1, 1), hit(Side.B, 2, 2)), log);
        return log;
    }

    /** "lane:ability" of every resolved effect, in the order they resolved. */
    private static List<String> resolved(List<MatchEvent> log) {
        return log.stream().filter(e -> e instanceof EffectResolved).map(e -> (EffectResolved) e)
                .map(r -> r.source().lane() + ":" + r.abilityId()).toList();
    }

    @Test
    void aKillAndADamageTakenEnterOneStackInLaneOrder() {
        // A's lane 1 kills B's 9F (T19 on lane 1); B's lane 2 damages A's lane 2, which survives (T13 on lane 2).
        // One stack: lane 1 enters first, lane 2 second, so lane 2 resolves first. Before, every destruction
        // trigger resolved before any damage trigger, so lane 1 came first.
        MatchState state = Boards.match(
                Boards.side(Subfaction.ADATTATI, 12000, "1:4V(4000/9000) 2:5F(100/9000)"),
                Boards.side(Subfaction.SEKTAC, 12000, "1:9F(100/1500) 2:6S(1000/9000)"));
        Boards.give(state.player(Side.A), 1, grows("T19", 100));
        Boards.give(state.player(Side.A), 2, grows("T13", 200));

        assertEquals(List.of("2:INLINE_1", "1:INLINE_1"), resolved(cycle1(state)));
    }

    @Test
    void twoAbilitiesOfOneCardEnterInWrittenOrder() {
        // The kill of B's 9F fires T38 (damage dealt) and T19 (a kill) on the same creature. Written T19 then T38:
        // T19 enters first, so T38 resolves first.
        MatchState state = Boards.match(
                Boards.side(Subfaction.ADATTATI, 12000, "1:4V(4000/9000)"),
                Boards.side(Subfaction.SEKTAC, 12000, "1:9F(100/1500)"));
        Boards.give(state.player(Side.A), 1, grows("T19", 100), grows("T38", 200));

        assertEquals(List.of("1:INLINE_2", "1:INLINE_1"), resolved(cycle1(state)));
    }

    @Test
    void writtenTheOtherWayRoundTheyResolveTheOtherWayRound() {
        // Written T38 then T19: T38 enters first, so T19 resolves first. Only the written order decides.
        MatchState state = Boards.match(
                Boards.side(Subfaction.ADATTATI, 12000, "1:4V(4000/9000)"),
                Boards.side(Subfaction.SEKTAC, 12000, "1:9F(100/1500)"));
        Boards.give(state.player(Side.A), 1, grows("T38", 200), grows("T19", 100));

        assertEquals(List.of("1:INLINE_2", "1:INLINE_1"), resolved(cycle1(state)));
    }
}
