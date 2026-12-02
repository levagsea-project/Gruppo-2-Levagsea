package quorma.gameengine.log;

import java.util.List;
import java.util.Objects;
import java.util.OptionalInt;
import quorma.gameengine.hand.HandResult;
import quorma.gameengine.model.Attack;
import quorma.gameengine.model.MatchResult;
import quorma.gameengine.model.Side;
import quorma.gameengine.model.Target;

/**
 * Everything that happens in a turn, in the order it happens. This is the in-memory base of the match log: a
 * later task turns it into JSON. Events carry only numbers, ids and lanes, never object references to state.
 */
public sealed interface MatchEvent {

    /** Evaluate: a player's hand, fixed for the turn (ruleset 7.3.2). */
    record HandEvaluated(int turn, Side side, HandResult hand, int multiplierPermille) implements MatchEvent {}

    /** Declare: an attack and its frozen target (ruleset 8). */
    record TargetDeclared(Attack attack) implements MatchEvent {}

    /**
     * Declare: an effect (E24) aimed an attack at another creature. {@code attack} is the attack as it was declared;
     * the redirected one resolves in the same cycle (ruleset 9.8).
     */
    record AttackRedirected(Attack attack, Target to, String abilityId) implements MatchEvent {}

    /** An attack that did not happen. {@code cycle} is 1 or 2. */
    record AttackSkipped(Attack attack, int cycle, SkipReason reason) implements MatchEvent {}

    /**
     * An attack that happened.
     *
     * @param atk                     the attacker's current ATK at the blow
     * @param mitigationPermille      share of the damage that goes through the target's percentage reductions
     * @param damage                  damage dealt to the target
     * @param defBefore               the target DEF just before this blow, the value spill uses
     * @param handMultiplierPermille  the attacker's hand multiplier
     * @param spillMultiplierPermille the multiplier spill used
     * @param spill                   damage to the opponent's life, 0 unless the attack killed
     * @param modifiers               the abilities that changed the numbers
     */
    record AttackResolved(
            Attack attack,
            int cycle,
            int atk,
            int advantagePermille,
            int effectiveAtk,
            int mitigationPermille,
            int damage,
            int defBefore,
            int defAfter,
            boolean killed,
            boolean mutualKill,
            int handMultiplierPermille,
            int spillMultiplierPermille,
            int spill,
            List<Modifier> modifiers)
            implements MatchEvent {

        public AttackResolved {
            modifiers = List.copyOf(modifiers);
        }
    }

    /** A creature was flagged destroyed. It stays in its lane until Refill. */
    record CreatureDestroyed(Side side, int lane, String cardId) implements MatchEvent {}

    /**
     * An effect of a spell or an equipment changed a creature (ruleset 10.5, 10.6). Logged after
     * {@code SpellResolved} or {@code EquipmentApplied}, one per effect and per creature it reached.
     */
    record CardEffectResolved(Side side, String cardId, String abilityId, String effectId, TargetRef target,
            List<StatChange> changes) implements MatchEvent {

        public CardEffectResolved {
            changes = List.copyOf(changes);
        }
    }

    /**
     * A creature that would have been destroyed was saved with full DEF (effect E12): Refill destroys it if it is
     * still in its lane.
     */
    record CreatureSaved(Side side, int lane, String cardId, String abilityId) implements MatchEvent {}

    /** A triggered ability was put on the stack. {@code stackSize} counts the stack after the push. */
    record EffectTriggered(CreatureRef source, String abilityId, String triggerId, String effectId, int stackSize)
            implements MatchEvent {}

    /**
     * The top of the stack resolved. {@code stacks} is the count for the effect's stack key after resolving,
     * empty if it has none; at {@code max_stacks} the effect resolves with no change.
     */
    record EffectResolved(
            CreatureRef source, String abilityId, String effectId, TargetRef target, List<StatChange> changes,
            OptionalInt stacks)
            implements MatchEvent {

        public EffectResolved {
            changes = List.copyOf(changes);
            Objects.requireNonNull(stacks, "stacks");
        }
    }

    /** The top of the stack did nothing (decision {@code 2026-11-14-stack-resolves-when-quiet}). */
    record EffectFizzled(CreatureRef source, String abilityId, String effectId, FizzleReason reason)
            implements MatchEvent {}

    /** Setup: a spell or equipment drawn while filling the lanes, set aside with no effect (ruleset 5.4). */
    record CardSetAside(Side side, String cardId) implements MatchEvent {}

    /**
     * Setup: the set-aside cards went back into the deck, which was shuffled again (ruleset 5.4; order: game-engine/AGENTS.md, determinism checklist).
     *
     * @param drawOrder card ids after the reshuffle, top first
     */
    record DeckReshuffled(Side side, int cardsReturned, List<String> drawOrder) implements MatchEvent {

        public DeckReshuffled {
            drawOrder = List.copyOf(drawOrder);
        }
    }

    /** Refill: a destroyed creature went to the discard pile and its lane is empty. */
    record CreatureDiscarded(Side side, int lane, String cardId) implements MatchEvent {}

    /** Refill: a creature was drawn into an empty lane. */
    record CardDrawn(Side side, int lane, String cardId) implements MatchEvent {}

    /** Refill: a drawn spell took effect and was discarded (ruleset 10.5). */
    record SpellResolved(Side side, int lane, String cardId) implements MatchEvent {}

    /** Refill: a drawn equipment waits for the next creature drawn (ruleset 10.6). */
    record EquipmentPending(Side side, String cardId) implements MatchEvent {}

    /** Refill: a waiting equipment was applied to the creature just drawn. */
    record EquipmentApplied(Side side, int lane, String equipmentId, String creatureId) implements MatchEvent {}

    /** Refill: an equipment found no creature to receive it (ruleset 10.7). */
    record EquipmentLost(Side side, String cardId) implements MatchEvent {}

    /** Refill: the deck was empty and the lane stays empty (ruleset 10.7). */
    record LaneLeftEmpty(Side side, int lane) implements MatchEvent {}

    /** An effect moved the top cards of a player's deck to the discard pile (E57), in deck order. */
    record CardsMilled(Side side, String abilityId, List<String> cardIds) implements MatchEvent {

        public CardsMilled {
            cardIds = List.copyOf(cardIds);
        }
    }

    /** An effect put a card of the deck on top or at the bottom (E49). */
    record CardMoved(Side side, String cardId, String position) implements MatchEvent {}

    /** An effect put a creature back into a lane from the discard pile (E36 with source discard). */
    record CreatureReturned(Side side, int lane, String cardId) implements MatchEvent {}

    /**
     * A replacement effect (E47) kept a lane empty when a creature would have been placed there (Refill, an E35 draw,
     * an E36 return). {@code cardId} is the card whose effect it is.
     */
    record RefillPrevented(Side side, int lane, String cardId) implements MatchEvent {}

    /**
     * A creature lost DEF bonuses with no effect resolving: they ended ({@code cause} {@code expired}, at the moment
     * their duration names) or a Confine reached it ({@code confine}, {@code abilityId} is the Confine ability; null
     * for {@code expired}). DEF goes from {@code defBefore} to {@code defAfter}, with no floor: at 0 or less a
     * {@code creature_destroyed} or {@code creature_saved} follows.
     */
    record DefBonusLost(Side side, int lane, String cardId, String cause, String abilityId, int defBefore, int defAfter)
            implements MatchEvent {

        public static final String EXPIRED = "expired";
        public static final String CONFINE = "confine";

        public DefBonusLost {
            Objects.requireNonNull(cardId, "cardId");
            if (!cause.equals(EXPIRED) && !cause.equals(CONFINE)) {
                throw new IllegalArgumentException("cause must be expired or confine, got " + cause);
            }
        }
    }

    /** End of turn: the match is over (ruleset 11). */
    record MatchEnded(int turn, MatchResult result) implements MatchEvent {}
}
