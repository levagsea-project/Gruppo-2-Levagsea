package quorma.gameengine.turn;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static quorma.gameengine.testkit.Attacks.hit;
import static quorma.gameengine.testkit.Blows.plain;
import static quorma.gameengine.testkit.Evaluators.evaluation;
import static quorma.gameengine.testkit.Evaluators.hand;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalInt;
import org.junit.jupiter.api.Test;
import quorma.gameengine.data.ConditionDef;
import quorma.gameengine.data.ExpansionDef;
import quorma.gameengine.data.ResClass;
import quorma.gameengine.data.Value;
import quorma.gameengine.hand.HandType;
import quorma.gameengine.log.CreatureRef;
import quorma.gameengine.log.FizzleReason;
import quorma.gameengine.log.MatchEvent;
import quorma.gameengine.log.MatchEvent.AttackResolved;
import quorma.gameengine.log.MatchEvent.CreatureDestroyed;
import quorma.gameengine.log.MatchEvent.EffectFizzled;
import quorma.gameengine.log.MatchEvent.EffectResolved;
import quorma.gameengine.log.MatchEvent.EffectTriggered;
import quorma.gameengine.log.StatChange;
import quorma.gameengine.model.AbilityRef;
import quorma.gameengine.model.Attack;
import quorma.gameengine.model.Creature;
import quorma.gameengine.model.InlineEffect;
import quorma.gameengine.model.MatchState;
import quorma.gameengine.model.Side;
import quorma.gameengine.model.Subfaction;
import quorma.gameengine.model.Target;
import quorma.gameengine.testkit.Boards;
import quorma.gameengine.testkit.TurnResolvers;

/**
 * Kills trigger T19 (Insaziabile) and the stack resolves: once every Cycle 1 blow has landed, and after each
 * Cycle 2 attack (decision {@code 2026-11-14-stack-resolves-when-quiet}). Side A is Adattati (Resistenza Umana),
 * side B is SEKTAC (Potenze Artificiali), no advantage between them. Insaziabile: +150 per mille of base ATK.
 */
class KillTriggerTest {

    private static final AbilityRef INSAZIABILE = new AbilityRef("K_INSAZIABILE");

    private final TurnResolver resolver = TurnResolvers.noEvaluation();
    private final Evaluation pairAgainstHighCard = evaluation(hand(HandType.PAIR, 3), 1100, hand(HandType.HIGH_CARD, 3), 1000);

    private static MatchState match(String boardA, String boardB) {
        return Boards.match(
                Boards.side(Subfaction.ADATTATI, 12000, boardA), Boards.side(Subfaction.SEKTAC, 12000, boardB));
    }

    private List<MatchEvent> cycle1(MatchState state, List<Attack> attacks) {
        List<MatchEvent> log = new ArrayList<>();
        resolver.cycle1(state, pairAgainstHighCard, attacks, log);
        return log;
    }

    private List<MatchEvent> cycle2(MatchState state, List<Attack> attacks) {
        List<MatchEvent> log = new ArrayList<>();
        resolver.cycle2(state, pairAgainstHighCard, attacks, log);
        return log;
    }

    private static List<MatchEvent> effects(List<MatchEvent> log) {
        return log.stream().filter(e -> e instanceof EffectTriggered || e instanceof EffectResolved).toList();
    }

    private static EffectTriggered triggered(Side side, Creature c, int stackSize) {
        return new EffectTriggered(CreatureRef.of(side, c), "K_INSAZIABILE", "T19", "E1", stackSize);
    }

    private static EffectResolved grew(Side side, Creature c, int before, int after, int stacks) {
        CreatureRef ref = CreatureRef.of(side, c);
        return new EffectResolved(ref, "K_INSAZIABILE", "E1", ref,
                List.of(new StatChange(StatChange.Stat.ATK, before, after)), OptionalInt.of(stacks));
    }

    @Test
    void aCycle1KillGrowsTheKillerAfterTheBlowAndItsSpill() {
        MatchState state = match("3:4V(4000/3000)", "3:9F(1000/1500)");
        Creature killer = Boards.give(state.player(Side.A), 3, INSAZIABILE);

        List<MatchEvent> log = cycle1(state, List.of(hit(Side.A, 3, 3)));

        // the blow and its spill use ATK 4000: (4000 - 1500) * 1100 / 1000 = 2750; then 4000 + 600
        assertEquals(List.of(
                plain(hit(Side.A, 3, 3), 1, 4000, 1000, 4000, 1500, -2500, true, 2750, false, 1100),
                new CreatureDestroyed(Side.B, 3, "9F"),
                triggered(Side.A, killer, 1),
                grew(Side.A, killer, 4000, 4600, 1)),
                log);
        assertEquals(4600, killer.currentAtk());
    }

    @Test
    void noKillNoTrigger() {
        MatchState state = match("3:4V(1000/3000)", "3:9F(1000/3000)");
        Boards.give(state.player(Side.A), 3, INSAZIABILE);
        List<MatchEvent> log = cycle1(state, List.of(hit(Side.A, 3, 3)));
        assertEquals(1, log.size(), "only the attack: " + log);
    }

    @Test
    void aKillerDestroyedInTheSameExchangeTriggersButFizzles() {
        MatchState state = match("3:4V(4000/1000)", "3:9F(2000/1500)");
        Creature killer = Boards.give(state.player(Side.A), 3, INSAZIABILE);

        List<MatchEvent> log = cycle1(state, List.of(hit(Side.A, 3, 3), hit(Side.B, 3, 3)));

        assertEquals(List.of(
                triggered(Side.A, killer, 1),
                new EffectFizzled(CreatureRef.of(Side.A, killer), "K_INSAZIABILE", "E1", FizzleReason.TARGET_DESTROYED)),
                log.subList(log.size() - 2, log.size()));
        assertEquals(4000, killer.currentAtk());
    }

    @Test
    void simultaneousKillsArePushedPotenzeArtificialiFirstSoResistenzaResolvesFirst() {
        MatchState state = match("1:4V(4000/5000) 2:5V(1000/500)", "1:9F(1000/1000) 2:KS(3000/5000)");
        Creature a1 = Boards.give(state.player(Side.A), 1, INSAZIABILE);
        Creature b2 = Boards.give(state.player(Side.B), 2, INSAZIABILE);

        List<MatchEvent> log = cycle1(state, List.of(hit(Side.A, 1, 1), hit(Side.B, 2, 2)));

        assertEquals(List.of(
                triggered(Side.B, b2, 1),
                triggered(Side.A, a1, 2),
                grew(Side.A, a1, 4000, 4600, 1),
                grew(Side.B, b2, 3000, 3450, 1)), // 3000 * 150 / 1000 = 450
                effects(log));
    }

    @Test
    void sameSideKillsArePushedInLaneOrder() {
        MatchState state = match("1:4V(4000/5000) 2:5V(2000/5000)", "1:9F(1000/1000) 2:KS(1000/1000)");
        Creature a1 = Boards.give(state.player(Side.A), 1, INSAZIABILE);
        Creature a2 = Boards.give(state.player(Side.A), 2, INSAZIABILE);

        List<MatchEvent> log = cycle1(state, List.of(hit(Side.A, 1, 1), hit(Side.A, 2, 2)));

        assertEquals(List.of(
                triggered(Side.A, a1, 1),
                triggered(Side.A, a2, 2),
                grew(Side.A, a2, 2000, 2300, 1),
                grew(Side.A, a1, 4000, 4600, 1)),
                effects(log));
    }

    @Test
    void aCycle2KillResolvesBeforeTheNextAttack() {
        MatchState state = match("1:4V(4000/3000) 4:5V(1000/5000)", "2:9F(1000/1000) 3:KS(1000/5000)");
        Creature killer = Boards.give(state.player(Side.A), 1, INSAZIABILE);

        List<MatchEvent> log = cycle2(state, List.of(hit(Side.A, 1, 2), hit(Side.B, 3, 4)));

        assertEquals(List.of(AttackResolved.class, CreatureDestroyed.class, EffectTriggered.class,
                        EffectResolved.class, AttackResolved.class),
                log.stream().map(Object::getClass).toList());
        assertEquals(grew(Side.A, killer, 4000, 4600, 1), log.get(3));
    }

    // ---- Only a combat kill of an enemy counts (T19, D_FinoAUccisione)

    /** Furia cieca as the base set writes it inline: when it kills, the adjacent ally in the lowest lane takes damage. */
    private static InlineEffect furiaCieca(int amount) {
        return new InlineEffect(List.of(new ExpansionDef("T19", Map.of(), "E7", Map.of("amount", new Value.IntV(amount)),
                "S7", Map.of(), "D_Istantanea", List.of(), ResClass.T)));
    }

    /** Ordine pagato's damage as the base set writes it inline: at the start of Cycle 1, if attacking, the adjacent ally takes damage. */
    private static InlineEffect ordinePagato(int amount) {
        return new InlineEffect(List.of(new ExpansionDef("T2", Map.of("phase", new Value.StrV("Ciclo 1")), "E7",
                Map.of("amount", new Value.IntV(amount)), "S7", Map.of(), "D_Istantanea",
                List.of(new ConditionDef("C1", Map.of())), ResClass.T)));
    }

    private static long kills(List<MatchEvent> log) {
        return log.stream().filter(e -> e instanceof EffectTriggered t && t.triggerId().equals("T19")).count();
    }

    @Test
    void anAllyKilledByFuriaCiecaIsNotAKillAndDoesNotChain() {
        // The kill of B's 9F fires Insaziabile (+600) and Furia cieca: the 2V in lane 2 takes 600 and dies. That
        // destruction is an effect's, of an ally: no T19 again, so Insaziabile grows once and Furia cieca does not
        // hit the 4T in lane 4.
        MatchState state = match("2:2V(100/500) 3:4V(4000/9000) 4:4T(100/500)", "3:9F(1000/1500)");
        Creature killer = Boards.give(state.player(Side.A), 3, INSAZIABILE, furiaCieca(600));

        List<MatchEvent> log = cycle1(state, List.of(hit(Side.A, 3, 3)));

        assertEquals(2, kills(log), log.toString());
        assertTrue(log.contains(new CreatureDestroyed(Side.A, 2, "2V")));
        assertEquals(4600, killer.currentAtk());
        assertEquals(500, Boards.creature(state.player(Side.A), 4).currentDef());
    }

    @Test
    void anAllyKilledByOrdinePagatoIsNotAKillAndTheUntilKillBonusStays() {
        // At the start of Cycle 1 the attacker's effect kills the 2V next to it: not a kill, so Insaziabile does not
        // fire and its +1000 until it kills (as Vestigio 3 gives) stays. Its blow on B's 9F (DEF 9000) does not kill.
        MatchState state = match("2:2V(100/500) 3:4V(4000/9000)", "3:9F(1000/9000)");
        Creature attacker = Boards.give(state.player(Side.A), 3, INSAZIABILE, ordinePagato(800));
        attacker.addUntilKillAtk(1000);

        List<MatchEvent> log = cycle1(state, List.of(hit(Side.A, 3, 3)));

        assertTrue(log.contains(new CreatureDestroyed(Side.A, 2, "2V")), log.toString());
        assertEquals(0, kills(log));
        assertEquals(5000, attacker.currentAtk());
    }

    @Test
    void aCombatKillOfAnEnemyStillCounts() {
        // Ordine pagato finds no adjacent ally and does nothing; the blow kills B's 9F: a combat kill of an enemy
        // still counts, so the +1000 until a kill ends and Insaziabile grows.
        MatchState state = match("3:4V(4000/9000)", "3:9F(1000/1500)");
        Creature killer = Boards.give(state.player(Side.A), 3, INSAZIABILE, ordinePagato(800));
        killer.addUntilKillAtk(1000);

        List<MatchEvent> log = cycle1(state, List.of(hit(Side.A, 3, 3)));

        assertEquals(1, kills(log));
        assertEquals(4600, killer.currentAtk()); // the +1000 until a kill ended with the blow, then +600
    }

    @Test
    void anEffectKillOfAnEnemyIsNotAKill() {
        // At the start of Cycle 1 the attacker's effect deals 2000 to the creature in front of it (S6), which dies
        // before the blow: a kill by an effect, so no T19 and the +1000 until a kill stays.
        MatchState state = match("3:4V(4000/9000)", "3:9F(1000/1500)");
        InlineEffect strikeFirst = new InlineEffect(List.of(new ExpansionDef("T2", Map.of("phase", new Value.StrV("Ciclo 1")),
                "E7", Map.of("amount", new Value.IntV(2000)), "S6", Map.of(), "D_Istantanea",
                List.of(new ConditionDef("C1", Map.of())), ResClass.T)));
        Creature attacker = Boards.give(state.player(Side.A), 3, INSAZIABILE, strikeFirst);
        attacker.addUntilKillAtk(1000);

        List<MatchEvent> log = cycle1(state, List.of(hit(Side.A, 3, 3)));

        assertTrue(log.contains(new CreatureDestroyed(Side.B, 3, "9F")), log.toString());
        assertEquals(0, kills(log));
        assertEquals(5000, attacker.currentAtk());
    }

    @Test
    void aCombatKillOfAnAllyIsNotAKill() {
        // An attack aimed at an ally (as a redirect can do) that destroys it: no T19, the until-kill bonus stays.
        MatchState state = match("2:2V(100/500) 3:4V(4000/9000)", "3:9F(1000/9000)");
        Creature attacker = Boards.give(state.player(Side.A), 3, INSAZIABILE);
        attacker.addUntilKillAtk(1000);

        List<MatchEvent> log = cycle2(state, List.of(new Attack(Side.A, 3, Optional.of(new Target(Side.A, 2)))));

        assertTrue(log.contains(new CreatureDestroyed(Side.A, 2, "2V")), log.toString());
        assertEquals(0, kills(log));
        assertEquals(5000, attacker.currentAtk());
    }
}
