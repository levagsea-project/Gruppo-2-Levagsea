package quorma.gameengine.turn;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import quorma.gameengine.data.ExpansionDef;
import quorma.gameengine.data.ResClass;
import quorma.gameengine.data.Value;
import quorma.gameengine.log.MatchEvent;
import quorma.gameengine.log.MatchEvent.CardDrawn;
import quorma.gameengine.log.MatchEvent.CardMoved;
import quorma.gameengine.log.MatchEvent.RefillPrevented;
import quorma.gameengine.model.Card;
import quorma.gameengine.model.EndReason;
import quorma.gameengine.model.Faction;
import quorma.gameengine.model.InlineEffect;
import quorma.gameengine.model.MatchResult;
import quorma.gameengine.model.MatchState;
import quorma.gameengine.model.Outcome;
import quorma.gameengine.model.PlayerState;
import quorma.gameengine.model.Side;
import quorma.gameengine.model.SpellCard;
import quorma.gameengine.model.Subfaction;
import quorma.gameengine.testkit.Boards;
import quorma.gameengine.testkit.TurnResolvers;

/**
 * Where a creature can be placed: E35 sends a creature it draws to the bottom of the deck when no empty lane can take
 * it, and E47 (Assegnazione sospesa) keeps the opponent's empty lanes empty for every placement until the End of turn
 * in which it resolves (Refill, E35, E36), so a player left with no creature loses at that End of turn (ruleset 11.1).
 * A is Adattati (Resistenza Umana), B is SEKTAC (Potenze Artificiali), which refills first.
 */
class PlacementTest {

    private final TurnResolver resolver = new TurnResolver(TurnResolvers.RULES);

    /** Assegnazione sospesa as the base set writes it: the opponent's empty lanes stay empty until the End of turn. */
    private static SpellCard assegnazioneSospesa() {
        return new SpellCard("SOSPESA", Faction.POTENZE_ARTIFICIALI, List.of(new InlineEffect(List.of(new ExpansionDef(
                "T25", Map.of(), "E47", Map.of("player", new Value.StrV("avversario")), "S30", Map.of(),
                "D_FinoAllaFineDelTurno", List.of(), ResClass.R)))));
    }

    /** La risposta prima della lettera's draw: the caster draws the top card (E35). */
    private static SpellCard drawFirst() {
        return new SpellCard("RISPOSTA", Faction.RESISTENZA_UMANA, List.of(new InlineEffect(List.of(new ExpansionDef(
                null, Map.of(), "E35", Map.of(), "S31", Map.of(), "D_Istantanea", List.of(), ResClass.I)))));
    }

    /** {@code side} casts {@code spell} now, as when it is drawn (ruleset 10.5). */
    private static List<MatchEvent> cast(MatchState state, Side side, SpellCard spell) {
        Game g = new Game(TurnResolvers.RULES, new quorma.gameengine.effects.AbilityBinder(TurnResolvers.RULES), state,
                null, CardEffects.NONE, new java.util.EnumMap<>(Side.class));
        List<MatchEvent> log = new ArrayList<>();
        g.castSpell(side, spell, log);
        return log;
    }

    private static List<String> ids(List<Card> cards) {
        return cards.stream().map(Card::id).toList();
    }

    @Test
    void e35SendsACreatureWithNoLaneToTheBottomOfTheDeck() {
        // A's five lanes are full when it casts the draw: the 4V on top has no lane, so it goes under the 5V.
        PlayerState a = Boards.side(Subfaction.ADATTATI, 12000,
                "1:9V(1000/9000) 2:8V(1000/9000) 3:7V(1000/9000) 4:6V(1000/9000) 5:3V(1000/9000)", "4V(1000/1000) 5V(1000/1000)");
        MatchState state = Boards.match(a, Boards.side(Subfaction.SEKTAC, 12000, "1:2S(100/9000)"));
        List<MatchEvent> log = cast(state, Side.A, drawFirst());

        assertEquals(List.of("5V", "4V"), ids(a.deck()));
        assertTrue(log.contains(new CardMoved(Side.A, "4V", "bottom")), log.toString());
    }

    @Test
    void e47KeepsTheOpponentsLanesEmptyForEveryPlacementUntilTheEndOfTheTurn() {
        // B refills first and draws Assegnazione sospesa: A's empty lane 1 is not refilled. Later in the turn A casts
        // a draw: its lanes 1 and 3-5 are kept empty, so the 4V goes to the bottom. After the End of turn the spell
        // has ended: the next Refill fills lane 1.
        PlayerState a = Boards.side(Subfaction.ADATTATI, 12000, "2:9V(1000/9000)", "4V(1000/1000) 5V(1000/1000)");
        PlayerState b = Boards.side(Subfaction.SEKTAC, 12000, "2:6S(1000/9000)", "7S(1000/9000)");
        b.deck().add(0, assegnazioneSospesa());
        MatchState state = Boards.match(a, b);
        List<MatchEvent> log = new ArrayList<>();
        resolver.refill(state, log);

        assertTrue(log.contains(new RefillPrevented(Side.A, 1, "SOSPESA")), log.toString());
        assertTrue(a.creatureAt(1).isEmpty());

        List<MatchEvent> drawn = cast(state, Side.A, drawFirst());
        assertTrue(drawn.contains(new CardMoved(Side.A, "4V", "bottom")), drawn.toString());
        assertTrue(a.creatureAt(1).isEmpty());

        Optional<MatchResult> result = resolver.endOfTurn(state, resolver.evaluate(state), new ArrayList<>());
        assertTrue(result.isEmpty());

        state.nextTurn();
        List<MatchEvent> next = new ArrayList<>();
        resolver.refill(state, next);
        assertTrue(next.contains(new CardDrawn(Side.A, 1, "5V")), next.toString());
    }

    @Test
    void aPlayerLeftWithNoCreatureByE47LosesAtThatEndOfTurn() {
        // A's only creature was destroyed in Combat; B's spell keeps every empty lane of A empty in this Refill, so A
        // has no creature at the End of turn and loses (ruleset 11.1), with cards still in the deck.
        PlayerState a = Boards.side(Subfaction.ADATTATI, 12000, "1:5V(1000/1000)!", "4V(1000/1000) 6V(1000/1000)");
        PlayerState b = Boards.side(Subfaction.SEKTAC, 12000, "1:6S(1000/9000)", "7S(1000/9000)");
        b.deck().add(0, assegnazioneSospesa());
        MatchState state = Boards.match(a, b);
        resolver.refill(state, new ArrayList<>());

        Optional<MatchResult> result = resolver.endOfTurn(state, resolver.evaluate(state), new ArrayList<>());
        assertEquals(Optional.of(new MatchResult(Outcome.B_WIN, EndReason.NO_CREATURES)), result);
        assertEquals(2, a.deck().size());
    }
}
