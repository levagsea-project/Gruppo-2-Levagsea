package quorma.gameengine.turn;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.Test;
import quorma.gameengine.data.ExpansionDef;
import quorma.gameengine.data.ResClass;
import quorma.gameengine.data.Value;
import quorma.gameengine.effects.AbilityBinder;
import quorma.gameengine.hand.Suit;
import quorma.gameengine.log.MatchEvent;
import quorma.gameengine.model.Creature;
import quorma.gameengine.model.CreatureCard;
import quorma.gameengine.model.Faction;
import quorma.gameengine.model.InlineEffect;
import quorma.gameengine.model.MatchState;
import quorma.gameengine.model.PlayerState;
import quorma.gameengine.model.Side;
import quorma.gameengine.model.SpellCard;
import quorma.gameengine.model.Subfaction;
import quorma.gameengine.testkit.Boards;
import quorma.gameengine.testkit.TurnResolvers;

/**
 * A spell's lasting effect on a group (S9, S10, S11) reaches the creatures in the group when the spell resolves, and
 * a T4 selection is made then: a creature placed later is not reached, and the selection does not change at the next
 * Evaluate (ruleset 10.5). A is Adattati (Resistenza Umana), B is SEKTAC (Potenze Artificiali).
 */
class SpellReachTest {

    private final TurnResolver resolver = new TurnResolver(TurnResolvers.RULES);
    private final AbilityBinder binder = new AbilityBinder(TurnResolvers.RULES);

    private static SpellCard spell(String id, Faction faction, ExpansionDef lasting) {
        return new SpellCard(id, faction, List.of(new InlineEffect(List.of(lasting))));
    }

    @Test
    void aGroupBonusReachesOnlyTheCreaturesInPlayWhenTheSpellResolves() {
        // A's lane 1 is empty: Refill draws the spell (+500 ATK to A's creatures until the next Refill), then the 7S
        // for lane 1. The 5V in lane 2 was there when the spell resolved and gets the bonus; the 7S does not.
        PlayerState a = Boards.side(Subfaction.ADATTATI, 12000, "2:5V(1000/3000)", "7S(1000/3000)");
        a.deck().add(0, spell("RALLY", Faction.RESISTENZA_UMANA, new ExpansionDef("T0", Map.of(), "E1",
                Map.of("mode", new Value.StrV("flat"), "amount", new Value.IntV(500)), "S9", Map.of(),
                "D_FinoAlProssimoRifornimento", List.of(), ResClass.C)));
        MatchState state = Boards.match(a, Boards.side(Subfaction.SEKTAC, 12000, "1:9F(100/9000)"));
        resolver.refill(state, new ArrayList<>());

        Board b = new Board(binder, state, null, 0);
        assertEquals(1, b.atkBonuses(Boards.creature(a, 2), null, null).size());
        assertEquals(List.of(), b.atkBonuses(Boards.creature(a, 1), null, null));
    }

    @Test
    void aT4SelectionIsMadeWhenTheSpellResolvesAndKept() {
        // B's spell keeps A's highest-ranked creature (S39, enemy) out of A's hand. When it resolves that is the 9F;
        // a King placed afterwards does not take its place at the next Evaluate.
        PlayerState a = Boards.side(Subfaction.ADATTATI, 12000, "1:5V(1000/3000) 2:9F(1000/3000)");
        PlayerState b = Boards.side(Subfaction.SEKTAC, 12000, "2:6S(1000/3000)");
        b.deck().add(spell("SILENCE", Faction.POTENZE_ARTIFICIALI, new ExpansionDef("T4", Map.of(), "E63", Map.of(),
                "S39", Map.of("filters", new Value.ListV(List.of(new Value.StrV("enemy")))),
                "D_FinoAlProssimoRifornimento", List.of(), ResClass.R)));
        MatchState state = Boards.match(a, b);
        List<MatchEvent> log = new ArrayList<>();
        resolver.refill(state, log);

        Creature nine = Boards.creature(a, 2);
        a.place(new Creature(new CreatureCard("KT", 13, Suit.VESTIGIO, Subfaction.ADATTATI, 1000, 3000), 3));
        Set<Creature> excluded = Hands.excluded(new Board(binder, state, null, 0));
        assertEquals(Set.of(nine), excluded);
    }
}
