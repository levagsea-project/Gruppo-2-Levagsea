package quorma.gameengine.effects;

import java.util.List;
import java.util.Map;
import java.util.OptionalInt;
import java.util.Set;
import quorma.gameengine.data.ResClass;
import quorma.gameengine.log.StatChange;
import quorma.gameengine.model.Creature;

/**
 * E59: cancels the bonuses on the creature's ATK and DEF (an equipment's DEF stays). If DEF falls to 0 or less the
 * creature is destroyed by effect, unless a T20 replacement saves it.
 */
public final class CancelBonusesEffect implements Effect {

    public static final String ID = "E59";

    @Override
    public String id() {
        return ID;
    }

    @Override
    public Set<ResClass> classes() {
        return Set.of(ResClass.T);
    }

    @Override
    public Map<String, ParamRule> modes() {
        return Map.of("", ParamRule.none());
    }

    @Override
    public Outcome apply(EffectContext ctx, Use use, Creature target) {
        int atk = target.currentAtk();
        int def = target.currentDef();
        target.cancelBonuses();
        if (target.currentDef() <= 0 && !target.destroyed()
                && !ctx.saveFromDestruction(use.targetSide(), target, use.after())) {
            target.markDestroyed();
            ctx.destroyed(use.targetSide(), target, use.ownerSide(), use.source(), use.after());
        }
        return new Outcome(List.of(new StatChange(StatChange.Stat.ATK, atk, target.currentAtk()),
                new StatChange(StatChange.Stat.DEF, def, target.currentDef())), OptionalInt.empty());
    }
}
