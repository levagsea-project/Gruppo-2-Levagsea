package quorma.gameengine.model;

import java.util.List;
import java.util.Objects;
import quorma.gameengine.effects.BoundExpansion;

/**
 * A lasting effect of a spell, left on its player's side of the table: a static effect on a group of creatures
 * (S9, S10, S11, S20), a replacement (T4, T23, T25, T34) or a triggered effect (T29). It ends with its duration.
 *
 * <p>Who it reaches is fixed when the spell resolves ({@code fixed}): the creatures of its group (S9, S10, S11)
 * then, or the creature a T4 selection chose then; a creature that enters play later is not reached, and one that
 * leaves stops being reached. S20 (the creatures forming the hand's combination) follows each turn's hand, and the
 * other auras (T25, T29) have no group, so for them {@code fixed} is null.</p>
 *
 * @param cardId    the spell
 * @param expansion the expansion, its id the spell's {@code INLINE_<n>}
 * @param lasting   how long it lasts
 * @param triggers  how many times it fired (one cell, shared by the copies of the record)
 * @param fixed     the creatures it reaches, chosen when the spell resolved; null when it is not fixed
 */
public record Aura(String cardId, BoundExpansion expansion, Lasting lasting, int[] triggers, List<Creature> fixed) {

    public Aura {
        Objects.requireNonNull(cardId, "cardId");
        Objects.requireNonNull(expansion, "expansion");
        Objects.requireNonNull(lasting, "lasting");
        fixed = fixed == null ? null : List.copyOf(fixed);
    }

    /** An aura whose reach is not fixed (S20, T25, T29). */
    public Aura(String cardId, BoundExpansion expansion, Lasting lasting) {
        this(cardId, expansion, lasting, new int[1], null);
    }

    /** An aura that reaches only {@code fixed}, the creatures chosen when the spell resolved. */
    public Aura(String cardId, BoundExpansion expansion, Lasting lasting, List<Creature> fixed) {
        this(cardId, expansion, lasting, new int[1], Objects.requireNonNull(fixed, "fixed"));
    }

    /** True if the reach was fixed when the spell resolved. */
    public boolean isFixed() {
        return fixed != null;
    }

    /** For a fixed aura: true if {@code c} was chosen and is still in play, not destroyed. */
    public boolean reachesFixed(Creature c) {
        if (c.destroyed() || c.leftPlay()) {
            return false;
        }
        for (Creature x : fixed) {
            if (x == c) {
                return true;
            }
        }
        return false;
    }

    /** False once the aura fired its {@code max_triggers} times. */
    public boolean canTrigger() {
        return expansion.maxTriggers() == 0 || triggers[0] < expansion.maxTriggers();
    }

    public void markTriggered() {
        triggers[0]++;
    }
}
