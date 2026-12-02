package quorma.gameengine.effects;

import static quorma.gameengine.effects.ParamRule.range;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.OptionalInt;
import java.util.Set;
import quorma.gameengine.data.ResClass;
import quorma.gameengine.log.TargetRef;
import quorma.gameengine.model.CreatureCard;
import quorma.gameengine.model.PlayerState;
import quorma.gameengine.model.Side;

/**
 * E36: places a creature in the lowest empty lane of the owner where it may be placed (or in {@code lane}, if it is
 * empty; an E47 can keep lanes empty, and then nothing happens). With
 * {@code source: discard} it is the last creature that went to the discard pile, back with full DEF and no modifiers;
 * with {@code source: deck}, the top card if it is a creature. Nothing happens with no empty lane or no creature.
 */
public final class ReturnCreatureEffect implements PlayerEffect {

    public static final String ID = "E36";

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
        return Map.of("", ParamRule.none().optInts(Map.of("lane", range(1, 5)))
                .optStrings(Map.of("source", Set.of("deck", "discard"))));
    }

    @Override
    public Optional<Resolution> apply(PlayerEffectContext ctx, Use use) {
        BoundExpansion e = use.expansion();
        Side owner = use.ownerSide();
        PlayerState p = ctx.player(owner);
        OptionalInt lane;
        if (e.effectParams().containsKey("lane")) {
            int wanted = e.intParam("lane");
            lane = p.creatureAt(wanted).isEmpty() && !ctx.placementPrevented(owner, wanted, use.log())
                    ? OptionalInt.of(wanted) : OptionalInt.empty();
        } else {
            lane = ctx.lowestOpenLane(owner, use.log());
        }
        Optional<Resolution> resolved = Optional.of(new Resolution(new TargetRef.PlayerRef(owner), List.of()));
        if (lane.isEmpty()) {
            return resolved;
        }
        if (e.stringParam("source").orElse("deck").equals("discard")) {
            for (int i = p.discard().size() - 1; i >= 0; i--) {
                if (p.discard().get(i) instanceof CreatureCard creatureCard) {
                    p.discard().remove(i);
                    ctx.place(owner, ctx.newCreature(creatureCard, lane.getAsInt()), false, use.log());
                    return resolved;
                }
            }
            return resolved;
        }
        if (!p.deck().isEmpty() && p.deck().get(0) instanceof CreatureCard creatureCard) {
            p.deck().remove(0);
            ctx.place(owner, ctx.newCreature(creatureCard, lane.getAsInt()), true, use.log());
        }
        return resolved;
    }
}
