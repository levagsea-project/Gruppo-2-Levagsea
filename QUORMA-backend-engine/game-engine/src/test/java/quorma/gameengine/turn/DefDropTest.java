package quorma.gameengine.turn;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import quorma.gameengine.hand.Suit;
import quorma.gameengine.log.MatchEvent;
import quorma.gameengine.log.MatchEvent.CardDrawn;
import quorma.gameengine.log.MatchEvent.CreatureDestroyed;
import quorma.gameengine.log.MatchEvent.CreatureDiscarded;
import quorma.gameengine.log.MatchEvent.CreatureSaved;
import quorma.gameengine.log.MatchEvent.DefBonusLost;
import quorma.gameengine.model.AbilityRef;
import quorma.gameengine.model.Creature;
import quorma.gameengine.model.CreatureCard;
import quorma.gameengine.model.Lasting;
import quorma.gameengine.model.MatchResult;
import quorma.gameengine.model.MatchState;
import quorma.gameengine.model.PlayerState;
import quorma.gameengine.model.Side;
import quorma.gameengine.model.Subfaction;
import quorma.gameengine.testkit.Boards;
import quorma.gameengine.testkit.TurnResolvers;

/**
 * DEF at 0 or less means destroyed (ruleset 4.2.6), also when no damage is dealt: a DEF bonus that ends (at the end
 * of Combat, at the start of Refill, at the End of turn) takes its DEF back with no floor, and a Confine strips the
 * DEF bonuses of the creatures it reaches, for good. A T20 replacement can still save the creature. A is Adattati,
 * B is SEKTAC; no attacks are made, so only the durations act.
 */
class DefDropTest {

    private final TurnResolver resolver = new TurnResolver(TurnResolvers.RULES);

    private static PlayerState sideA() {
        return Boards.side(Subfaction.ADATTATI, 12000, "1:5V(1000/3000) 2:6F(1000/3000)");
    }

    private static PlayerState sideB() {
        return Boards.side(Subfaction.SEKTAC, 12000, "1:9F(100/9000) 2:5T(100/9000) 3:4S(100/9000)");
    }

    /** Cycle 2 with no attacks: the end of Combat, where what lasts until it ends. */
    private List<MatchEvent> endOfCombat(MatchState state) {
        List<MatchEvent> log = new ArrayList<>();
        resolver.cycle2(state, resolver.evaluate(state), List.of(), log);
        return log;
    }

    private static <T extends MatchEvent> List<T> only(List<MatchEvent> log, Class<T> type) {
        return log.stream().filter(type::isInstance).map(type::cast).toList();
    }

    @Test
    void aBonusThatEndsAtTheEndOfCombatDestroysADamagedCreature() {
        // 3000 + 2000 = 5000, 4500 damage leaves 500; the bonus ends: 500 - 2000 = -1500, destroyed.
        PlayerState a = sideA();
        Creature c = Boards.creature(a, 1);
        c.addDef(2000, new Lasting(Lasting.END_OF_COMBAT, 1, null));
        c.takeDamage(4500);
        List<MatchEvent> log = endOfCombat(Boards.match(a, sideB()));

        assertTrue(c.destroyed());
        assertEquals(-1500, c.currentDef());
        int lost = log.indexOf(new DefBonusLost(Side.A, 1, "5V", DefBonusLost.EXPIRED, null, 500, -1500));
        int destroyed = log.indexOf(new CreatureDestroyed(Side.A, 1, "5V"));
        assertTrue(lost >= 0 && destroyed > lost, "the lost bonus, then the destruction: " + log);
    }

    @Test
    void aBonusThatEndsOnAnUndamagedCreatureOnlyTakesItsDefBack() {
        PlayerState a = sideA();
        Creature c = Boards.creature(a, 1);
        c.addDef(2000, new Lasting(Lasting.END_OF_COMBAT, 1, null));
        c.takeDamage(1000);
        List<MatchEvent> log = endOfCombat(Boards.match(a, sideB()));

        assertFalse(c.destroyed());
        assertEquals(2000, c.currentDef());
        assertEquals(List.of(new DefBonusLost(Side.A, 1, "5V", DefBonusLost.EXPIRED, null, 4000, 2000)),
                only(log, DefBonusLost.class));
        assertEquals(List.of(), only(log, CreatureDestroyed.class));
    }

    @Test
    void custodeSavesACreatureWhoseBonusEnds() {
        // E12: DEF back to the base DEF (3000), and the next Refill destroys it.
        PlayerState a = sideA();
        Creature c = Boards.give(a, 1, new AbilityRef("K_CUSTODE"));
        c.addDef(2000, new Lasting(Lasting.END_OF_COMBAT, 1, null));
        c.takeDamage(4500);
        List<MatchEvent> log = endOfCombat(Boards.match(a, sideB()));

        assertFalse(c.destroyed());
        assertTrue(c.condemned());
        assertEquals(3000, c.currentDef());
        assertEquals(1, only(log, CreatureSaved.class).size());
        assertEquals(List.of(), only(log, CreatureDestroyed.class));
    }

    @Test
    void aBonusThatEndsAtTheStartOfRefillDestroysAndTheLaneIsRefilled() {
        // Given in turn 1 until the next Refill; in turn 2 it ends before the discards, so the lane is refilled.
        PlayerState a = Boards.side(Subfaction.ADATTATI, 12000, "1:5V(1000/3000) 2:6F(1000/3000)", "7S(1000/2000)");
        Creature c = Boards.creature(a, 1);
        c.addDef(2000, new Lasting(Lasting.NEXT_REFILL, 1, null));
        c.takeDamage(4000);
        List<MatchEvent> log = new ArrayList<>();
        resolver.refill(Boards.match(a, sideB(), 2), log);

        assertTrue(c.destroyed());
        int lost = log.indexOf(new DefBonusLost(Side.A, 1, "5V", DefBonusLost.EXPIRED, null, 1000, -1000));
        int destroyed = log.indexOf(new CreatureDestroyed(Side.A, 1, "5V"));
        int discarded = log.indexOf(new CreatureDiscarded(Side.A, 1, "5V"));
        int drawn = log.indexOf(new CardDrawn(Side.A, 1, "7S"));
        assertTrue(lost >= 0 && destroyed > lost && discarded > destroyed && drawn > discarded, log.toString());
        assertEquals("7S", Boards.creature(a, 1).card().id());
    }

    @Test
    void aBonusThatEndsAtTheEndOfTheTurnDestroysAfterTheDefeatCheck() {
        PlayerState a = sideA();
        Creature c = Boards.creature(a, 1);
        c.addDef(2000, new Lasting(Lasting.END_OF_TURN, 1, null));
        c.takeDamage(4500);
        MatchState state = Boards.match(a, sideB());
        List<MatchEvent> log = new ArrayList<>();
        Optional<MatchResult> result = resolver.endOfTurn(state, resolver.evaluate(state), log);

        assertTrue(result.isEmpty());
        assertTrue(c.destroyed());
        assertTrue(log.contains(new CreatureDestroyed(Side.A, 1, "5V")), log.toString());
    }

    @Test
    void confineStripsTheDefBonusesOfTheCreaturesItReachesForGood() {
        // A's Confine in lane 2 reaches B's lanes 1 and 3 (the adjacent ones), not lane 2.
        PlayerState a = sideA();
        Creature confine = Boards.give(a, 2, new AbilityRef("K_CONFINE"));
        PlayerState b = sideB();
        Creature left = Boards.creature(b, 1);
        Creature opposite = Boards.creature(b, 2);
        left.addDef(2000, Lasting.permanent());
        opposite.addDef(2000, Lasting.permanent());
        MatchState state = Boards.match(a, b);
        List<MatchEvent> log = endOfCombat(state);

        assertEquals(9000, left.currentDef());
        assertEquals(11000, opposite.currentDef());
        List<DefBonusLost> lost = only(log, DefBonusLost.class);
        assertEquals(1, lost.size());
        assertEquals(new DefBonusLost(Side.B, 1, "9F", DefBonusLost.CONFINE, lost.get(0).abilityId(), 11000, 9000),
                lost.get(0));

        // The Confine creature goes: the bonus does not come back.
        confine.markDestroyed();
        endOfCombat(state);
        assertEquals(9000, left.currentDef());
    }

    @Test
    void aConfinePlacedInRefillStripsAndCanDestroy() {
        // B's 4S in lane 3 has 9000 + 2000, took 10000 damage (1000 left): A's Confine drawn into lane 2 strips the
        // bonus, -1000, destroyed.
        PlayerState a = Boards.side(Subfaction.ADATTATI, 12000, "1:5V(1000/3000)");
        a.deck().add(new CreatureCard("8S", 8, Suit.SPIRA, Subfaction.ADATTATI, 1000, 3000,
                List.of(new AbilityRef("K_CONFINE"))));
        PlayerState b = sideB();
        Creature right = Boards.creature(b, 3);
        right.addDef(2000, Lasting.permanent());
        right.takeDamage(10000);
        List<MatchEvent> log = new ArrayList<>();
        resolver.refill(Boards.match(a, b), log);

        assertEquals("8S", Boards.creature(a, 2).card().id());
        assertTrue(right.destroyed());
        int drawn = log.indexOf(new CardDrawn(Side.A, 2, "8S"));
        int destroyed = log.indexOf(new CreatureDestroyed(Side.B, 3, "4S"));
        assertTrue(drawn >= 0 && destroyed > drawn, log.toString());
        assertEquals(-1000, only(log, DefBonusLost.class).get(0).defAfter());
    }
}
