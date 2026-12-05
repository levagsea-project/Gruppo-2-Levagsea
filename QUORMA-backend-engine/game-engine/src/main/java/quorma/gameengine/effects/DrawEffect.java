package quorma.gameengine.effects;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalInt;
import java.util.Set;
import quorma.gameengine.data.ResClass;
import quorma.gameengine.log.MatchEvent.CardMoved;
import quorma.gameengine.log.TargetRef;
import quorma.gameengine.model.CreatureCard;
import quorma.gameengine.model.PlayerState;
import quorma.gameengine.model.Side;

/**
 * E35: draws the top card. A creature goes to the lowest empty lane where it may be placed (an E47 can keep lanes
 * empty); with none, {@code creature_without_lane} says where it goes: {@code bottom}, the bottom of the deck
 * ({@code card_moved}). A spell resolves at once, an equipment waits for the next creature drawn.
 */
public final class DrawEffect implements PlayerEffect {

    public static final String ID = "E35";

    @Override
    public String id() {
        return ID;
    }

    @Override
    public Set<ResClass> classes() {
        return Set.of(ResClass.I);
    }

    @Override
    public Map<String, ParamRule> modes() {
        return Map.of("", ParamRule.none().optStrings(Map.of("creature_without_lane", Set.of("bottom"))));
    }

    @Override
    public Optional<Resolution> apply(PlayerEffectContext ctx, Use use) {
        Side side = use.playerSide();
        PlayerState p = ctx.player(side);
        Optional<Resolution> resolved = Optional.of(new Resolution(new TargetRef.PlayerRef(side), List.of()));
        if (p.deck().isEmpty()) {
            return resolved;
        }
        if (p.deck().get(0) instanceof CreatureCard creature) {
            OptionalInt lane = ctx.lowestOpenLane(side, use.log());
            if (lane.isPresent()) {
                ctx.draw(side, lane.getAsInt(), use.log());
            } else {
                // creature_without_lane: bottom (the only value so far)
                p.deck().remove(0);
                p.deck().add(creature);
                use.log().add(new CardMoved(side, creature.id(), "bottom"));
            }
            return resolved;
        }
        ctx.draw(side, p.lowestEmptyLane().orElse(1), use.log());
        return resolved;
    }
}
