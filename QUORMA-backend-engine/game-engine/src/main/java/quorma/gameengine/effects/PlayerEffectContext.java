package quorma.gameengine.effects;

import java.util.List;
import java.util.OptionalInt;
import quorma.gameengine.log.MatchEvent;
import quorma.gameengine.model.Creature;
import quorma.gameengine.model.CreatureCard;
import quorma.gameengine.model.PlayerState;
import quorma.gameengine.model.Side;

/** What the turn offers to a {@link PlayerEffect}: the players' state, and the two ways cards reach a lane. */
public interface PlayerEffectContext {

    /** The state of {@code side}'s player: life, deck, discard pile, lanes. */
    PlayerState player(Side side);

    /**
     * Draws the top card of {@code side}'s deck for {@code lane} (ruleset 10.4 to 10.6): a creature is placed there, a
     * spell resolves, an equipment waits. Returns true if the lane was filled.
     */
    boolean draw(Side side, int lane, List<MatchEvent> log);

    /** Places {@code creature} in its empty lane and runs what placing triggers; {@code drawn} says where it came from. */
    void place(Side side, Creature creature, boolean drawn, List<MatchEvent> log);

    /**
     * True if a replacement (E47 with T25) keeps {@code lane} of {@code side} empty now: a creature may not be placed
     * there. Logs {@code refill_prevented} for it in {@code log}.
     */
    boolean placementPrevented(Side side, int lane, List<MatchEvent> log);

    /**
     * The lowest empty lane of {@code side} where a creature may be placed now, skipping (and logging) the lanes an
     * E47 keeps empty; empty if there is none.
     */
    default OptionalInt lowestOpenLane(Side side, List<MatchEvent> log) {
        PlayerState p = player(side);
        for (int lane = 1; lane <= PlayerState.LANES; lane++) {
            if (p.creatureAt(lane).isEmpty() && !placementPrevented(side, lane, log)) {
                return OptionalInt.of(lane);
            }
        }
        return OptionalInt.empty();
    }

    /** A new creature of {@code card} for {@code lane}, with its abilities bound. */
    Creature newCreature(CreatureCard card, int lane);
}
