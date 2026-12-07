
# Base Rulebook (v1.0-beta)

> **Status: beta, not yet released.** The game is complete and playable. Version 1.0 will be the release version: until then rules, data and engine may still change. After the release every version will stay unchanged (see 13). The numbers are the ones in play: balancing may still change them, and every change is recorded. This is the English translation of the Italian rulebook (Regolamento): if the two ever disagree, the Italian text applies.

## 0. Golden Rules

> **In short:** during a match nobody makes decisions, a card's text matters more than the rulebook, and numbers are always worked out in the same order.

0. **No decisions.** During a match the players make no decisions. The game is deterministic: with the same decks and the same random seed the match always plays out the same way.
1. **The card first.** If a card's text contradicts the rulebook, the card's text applies.
2. **Order of modifiers.** When several modifiers change the same number, the additive ones (such as +600) apply first, then the multiplicative ones (such as ×1.1, worked out in per mille: see 13.1), and finally the result is rounded down to a whole number. An effect that sets a value applies after all the modifiers. If several effects set the same value, the last one that happened applies.

## 1. The Match at a Glance

> **In short:** one page to understand how a match runs. The precise rules are in the sections that follow.

1. **Goal.** You win if you bring your opponent's life to 0 or less, or if you leave them with no creatures in play (see 11).
2. **The table.** Each player has a deck of 32 cards and 5 lanes, side by side. Each lane holds one creature. Spells and equipment do not take up lanes: they take effect as soon as they are drawn.
3. **The turn.** The two players play each turn together, in five phases:
    1. **Evaluation**: each player's creatures in play form a poker hand. The hand decides which creatures attack and how much the damage that reaches the opposing player is worth.
    2. **Declaration**: each attacking creature picks its target, usually the creature in the lane opposite.
    3. **Combat**: the creatures strike. When a blow kills its target, the excess damage carries over to the opponent's life (the spill), multiplied according to the hand.
    4. **Resupply**: destroyed creatures leave the table and empty lanes are filled by drawing from the deck.
    5. **End of turn**: the game checks whether someone has lost.
4. **How to read the rulebook.** Each section opens with an «In short» summary; the numbered rules that follow it are what applies. The game's words are explained in the Glossary (2). Examples help understanding, but they add no rules.

## 2. Glossary

> **In short:** the words the rulebook uses with a precise meaning.

1. **Lane**: one of a player's 5 spaces, numbered 1 to 5 from left to right. Each lane holds at most one creature. The two players' lanes face each other: one player's lane 3 is opposite the other's lane 3.
2. **In play**: in a lane of either player. If an effect says «your» or «your opponent's», only that player counts.
3. **Adjacent**: two creatures of the same player are adjacent if the numbers of their lanes differ by exactly 1. Lanes 1 and 5 are not adjacent.
4. **Attacker**: a creature chosen by the poker hand to attack this turn (7.3). A non-attacker is any other creature of the same player.
5. **ATK (Attack)**: how hard a creature hits. Base ATK is the one printed on the card; current ATK is base ATK with the modifiers in force (4.2); effective ATK is current ATK with the subfaction advantage (9.1).
6. **DEF (Defense)**: a creature's health. Base DEF is the DEF printed on the card, plus the effects that raise base DEF. Current DEF is what is left after the damage taken.
7. **Destroyed**: a creature with DEF 0 or less. It stays in its lane, marked as destroyed, until the Resupply. A destroyed creature no longer attacks, cannot be chosen as a target and neither gives nor receives effects, unless an effect says otherwise. The exceptions are its effects tied to the blow or the effect that destroys it: «when it is destroyed», «when it takes damage» (also from the damage that destroys it), «when it deals damage» and «when it kills» (even if it dies in the same exchange) still trigger.
8. **Hand**: the poker hand formed by a player's creatures in play during the Evaluation (7).
9. **Spill (overflow)**: the excess damage of a killing blow, which carries over to the opposing player's life after being multiplied by the hand's multiplier (9.6).
10. **Tier**: a creature's rarity level, which depends on its rank (4.2).
11. **Keyword**: a rule with a name, printed on the card (for example Shield or Lethal).
12. **Evolution**: an effect that a creature of any suit can have. It gives the creature one more effect when it is triggered (4.2).
13. **Stack**: the list of triggered effects waiting to resolve (12).
14. **Player A and player B**: player A is the one who started the match, player B is the other. They only serve to decide the order when everything else is equal.

## 3. Factions, Subfactions and Suits

> **In short:** two factions, each with four subfactions. Each subfaction is strong against one subfaction and weak against another. The four suits are shared by both factions.

1. There are two factions: the Human Resistance and the Artificial Powers. Each faction has its own set (pool) of cards.
2. Each faction is divided into four subfactions, and every creature belongs to a subfaction:
    - Human Resistance: the Adapted, Sealbreakers, Namebearers, Landmarkers.
    - Artificial Powers: SEKTAC (Echoless), MEROZYN (Fractured), EFFRIX (Miswritten), YLMOR (Unfinished).
3. Every creature also belongs to a suit. There are four suits, shared by both factions: Bond, Fracture, Spiral and Vestige. Suits count for the poker hand (7.1) and for the suit synergies (7.4).
4. Each subfaction is strong against one subfaction and weak against another; the advantage changes effective ATK (9.1). The relations are mutual: if A is strong against B, B is weak against A. They form two cycles, in which each subfaction is strong against the next one:
    - Cycle of the World: Sealbreakers → SEKTAC → Landmarkers → YLMOR → back to Sealbreakers.
    - Cycle of Identity: EFFRIX → the Adapted → MEROZYN → Namebearers → back to EFFRIX.

| Subfaction | Strong against | Weak against |
|---|---|---|
| The Adapted | MEROZYN | EFFRIX |
| Sealbreakers | SEKTAC | YLMOR |
| Namebearers | EFFRIX | MEROZYN |
| Landmarkers | YLMOR | SEKTAC |
| SEKTAC | Landmarkers | Sealbreakers |
| MEROZYN | Namebearers | The Adapted |
| EFFRIX | The Adapted | Namebearers |
| YLMOR | Sealbreakers | Landmarkers |

## 4. Cards

> **In short:** there are three kinds of cards. Creatures stand in the lanes and fight; spells and equipment take effect as soon as they are drawn.

### 4.1 Deck

1. A deck has exactly 32 cards.
2. All the cards of a deck come from the pool of a single faction, the main faction.
3. The main faction decides how many creatures and how many spells and equipment the deck contains:

| Main faction | Creatures | Spells and equipment |
|---|---|---|
| Human Resistance | 20-23 | 9-12 |
| Artificial Powers | 24-27 | 5-8 |

4. A deck cannot have two creatures of the same rank and the same suit: at most one creature for each combination of rank and suit (for example, a single 7 of Spiral).
5. A deck contains at most one copy of each spell and of each equipment.

### 4.2 Creatures

1. A creature has these attributes:
    - Name
    - Faction (Human Resistance or Artificial Powers)
    - Subfaction
    - Rank: Ace, 2, 3, 4, 5, 6, 7, 8, 9, 10, Jack, Queen, King
    - Suit: Bond, Fracture, Spiral or Vestige
    - Attack (ATK) and Defense (DEF)
    - Abilities (if it has any)
2. A creature's Tier (rarity level) depends on its rank:
    - Tier 1: from 2 to 6
    - Tier 2: from 7 to 10
    - Tier 3: Jack, Queen, King
    - Tier 4: Ace
    The Tier does not change the statistics and does not make a card stronger by itself, but higher-Tier cards weigh more on the game and more often have abilities.
3. Base ATK never changes. Current ATK is base ATK plus the modifiers in force, applied in the order of Golden Rule 2.
4. Current ATK never goes below 0. A creature with ATK 0 still attacks, but deals no damage.
5. When a creature takes damage, its DEF goes down by the same amount. Damage stays from one turn to the next: DEF does not go back to its full value by itself.
6. When a creature's DEF reaches 0 or less, the creature is destroyed. It stays in its lane, marked as destroyed, until the Resupply, when it goes to the discard pile. Meanwhile it cannot be chosen as a target, unless an effect allows it. This also applies when DEF goes down without damage: a DEF penalty, a DEF bonus that ends, or a DEF bonus that an effect takes away (Border, Conformity). A DEF bonus taken away or ended never leaves DEF «at least at 1»: a wounded creature kept alive by a temporary bonus is destroyed when the bonus ends. An effect that saves from a destruction (for example Guardian) can prevent it.
7. A heal raises a creature's DEF by the amount stated, but never above its base DEF. A destroyed creature is not healed. An effect that raises base DEF raises the maximum that heals can reach, but does not heal by itself. An effect that raises DEF without being a heal can take it above base DEF.
8. A creature can have keywords. A keyword is a rule with a name printed on the card.
9. An Evolution is an effect that a creature of any suit can have. It gives the creature one more effect when it is triggered. An Evolution is triggered when its trigger condition is met, or when an effect says that it is triggered anyway.

### 4.3 Spells

1. A spell has these attributes: Name, Faction (Human Resistance or Artificial Powers), Effect.
2. When it is drawn during the Resupply, a spell takes effect at once; then it is discarded and the player draws another card for the same lane (10.5). The effects it triggers go on the stack and resolve before the next card is drawn.
3. A spell drawn during the Setup has no effect (5.4).
4. An effect of a spell that lasts over time and concerns a group of creatures (your creatures, your opponent's, all creatures) concerns the creatures of the group at the moment the spell takes effect: a creature that enters play later, even in the same Resupply, does not get it, and a creature that leaves play no longer has it. In the same way, an effect that picks a creature (for example the one with the highest rank) picks it when the spell takes effect, and the choice does not change. The exception is «the creatures that form the hand's combination», which follows the hand of each turn.

### 4.4 Equipment

1. An equipment has these attributes: Name, Faction (Human Resistance or Artificial Powers), Effect.
2. When it is drawn during the Resupply, an equipment stays pending and the player draws another card for the same lane (10.6). The effects it triggers go on the stack and resolve before the next card is drawn.
3. A pending equipment applies to the next creature drawn in that Resupply phase. If the next card drawn is another spell or another equipment, the effect waits for the following creature. If no creature arrives, the equipment is lost (10.7).
4. The effects of equipment add up with every other modifier. If several pending equipment apply to the same creature, they all apply; if two set the same value, the one drawn last applies.
5. An equipment drawn during the Setup has no effect (5.4).

## 5. Setup

> **In short:** the decks are shuffled and the 5 lanes are filled with creatures. Spells and equipment drawn now go back into the deck.

1. Each deck is shuffled.
2. Each player starts with 12 000 life points.
3. Each player draws from the top of their deck until each of their 5 lanes holds a creature.
4. During the Setup only creatures go into the lanes. The spells and equipment drawn are set aside with no effect and, at the end of the Setup, shuffled back into the deck.

## 6. Turn Structure

> **In short:** the two players play each turn together, one phase at a time.

1. Turns are simultaneous: the two players carry out each phase together. The phases, in order, are:
    1. Evaluation (7)
    2. Declaration (8)
    3. Combat (9): start of combat, Cycle 1, Cycle 2, end of combat
    4. Resupply (10)
    5. End of turn (11)
2. A match lasts at most 50 turns (11.4).

## 7. Evaluation Phase

> **In short:** each player's creatures in play form a poker hand. The hand decides which creatures attack and the spill multiplier; the number of creatures of the same suit activates the synergies. Everything stays fixed until the next turn's Evaluation.

### 7.1 The poker hand

1. Each player's creatures in play form a poker hand using their ranks and suits.
2. The Ace counts as a high or a low card. The lowest straight is A-2-3-4-5, the highest is 10-J-Q-K-A (the Royal flush, if of the same suit). Straights do not wrap around: Q-K-A-2-3 is not a straight.
3. A player with fewer than 5 creatures uses the best hand those creatures can form. Straight, Flush, Full house, Straight flush, Royal flush and Five of a kind need 5 creatures. High card is a valid hand. A player with no creatures has no hand: it is the worst hand, it has no attackers and its spill multiplier is 0.
4. If the creatures form several hands, the best in the ranking is used (7.2).
5. A Five of a kind is formed by five creatures of the same rank. Since a deck has a single creature per rank and suit, it is possible only when an effect makes a creature count as another rank. Without these effects, the best hand with the same rank is Four of a kind.
6. An effect that makes a creature count as another rank (also in addition to its own) is used only if it gives a better hand: otherwise the creature counts with its own rank. If the effect applies only to certain hands, what counts is the hand obtained by using it.

### 7.2 Ranking and ties

1. The ranking of the poker hands, from best to worst:
    1. Five of a kind (5 creatures of the same rank)
    2. Royal flush (10, J, Q, K and Ace of the same suit)
    3. Straight flush (5 creatures of consecutive ranks, all of the same suit)
    4. Four of a kind (4 creatures of the same rank)
    5. Full house (a Three of a kind and a Pair: 3 creatures of one rank and 2 of another)
    6. Flush (5 creatures of the same suit)
    7. Straight (5 creatures of consecutive ranks, of any suits)
    8. Three of a kind (3 creatures of the same rank)
    9. Four of the same suit (4 creatures of the same suit)
    10. Two pair (2 creatures of one rank and 2 of another)
    11. Pair (2 creatures of the same rank)
    12. High card (none of the hands above: the creature with the highest rank counts)
2. Two hands of the same type are compared with the rules of poker: first the ranks of the groups (for example the rank of the pair), then the kickers (the other creatures) from highest to lowest. The ranks of the groups are always compared before the kickers.
3. In comparisons the Ace counts as a high card, except in the straight A-2-3-4-5, whose highest card is the 5. A straight is compared by its highest card.
4. A Four of the same suit is compared by the ranks of its four creatures, from highest to lowest, then by the rank of the fifth creature (the kicker), if there is one. A Five of a kind is compared by its rank.
5. If one hand has fewer creatures than the other, each missing kicker is worth 0: a kicker of 5 beats an absent card.
6. Suits and lanes never break a tie between hands.

### 7.3 Attackers and multiplier

1. Each poker hand decides which creatures attack (the attackers) and the multiplier of the spill damage (9.6):

| Hand | Attackers | Multiplier |
|---|---|---|
| High card | The creature with the highest rank (the Ace counts as high) | ×1.00 |
| Pair | The 2 creatures of the pair | ×1.15 |
| Two pair | The 4 creatures of the two pairs | ×1.34 |
| Four of the same suit | The 3 creatures of the suit with the highest rank (with equal rank, the one in the lowest lane); the fourth and fifth creatures do not attack | ×1.28 |
| Three of a kind | The 3 creatures of the three of a kind | ×1.50 |
| Straight | All 5 | ×1.60 |
| Flush | All 5 | ×1.70 |
| Full house | All 5 | ×1.80 |
| Four of a kind | The 4 creatures of the four of a kind | ×2.20 |
| Straight flush | All 5 | ×2.60 |
| Royal flush | All 5 | ×3.00 |
| Five of a kind | All 5 | ×3.50 |

2. The hand and the multiplier stay fixed for the whole turn. A creature destroyed during combat still counts as part of the hand until the next Evaluation.

### 7.4 Suit synergies

1. During the Evaluation each player's creatures in play are counted by suit. A suit with 3, 4 or 5 creatures in play of the same player activates a synergy: its effects apply to that player's creatures of that suit, unless the text says otherwise.
2. Synergies are cumulative: with N creatures of a suit in play, every level (Tier) from 3 up to N applies.
3. If an effect says «Replaces the effect of Tier X», the effect of Tier X stops applying while the Tier that replaces it is active. A Tier is active when the required number of creatures is reached, even if its effect has not been used yet.
4. The suit count stays fixed for the whole turn, like the poker hand: a creature destroyed during combat still counts for the Tier until the next Evaluation. The conditions written inside an effect (adjacent, non-attacker and the like), instead, are checked at the moment they are needed, and a destroyed creature no longer meets them.
5. The effects of the synergies are these:

| Suit | Creatures | Effect |
|---|---|---|
| Bond | 3 | Each Bond creature gains +600 ATK while it is adjacent to another Bond creature. |
| Bond | 4 | Each Bond creature grants +400 ATK to each adjacent attacker, even if it is an attacker itself. |
| Bond | 5 | Each Bond creature gains +1000 ATK. Bond creatures are always considered adjacent to each other for card effects. |
| Fracture | 3 | A Fracture attacker gains +800 ATK when it attacks a target whose current DEF is higher than the attacker's current ATK (without this bonus). Both values are taken at the start of the cycle in which the attack resolves. |
| Fracture | 4 | When a Fracture attacker kills a target, the hand multiplier used for its spill is multiplied by 1.10 for that attack, and its spill counts the target's DEF before the killing blow as 90% of its value. |
| Fracture | 5 | When a Fracture attacker kills a target, the hand multiplier used for its spill is multiplied by 1.2 for that attack, and its spill counts the target's DEF before the killing blow as 70% of its value. The current ATK of Fracture creatures cannot be reduced by effects. Replaces the effect of Tier 4. |
| Spiral | 3 | For each Evolution triggered on one of your creatures, each of your Spiral creatures gains +350 ATK. |
| Spiral | 4 | Every numeric value of the Evolution effects of Spiral creatures is multiplied by 1.3 before it is used. |
| Spiral | 5 | The Evolution of each Spiral creature is triggered even if its trigger condition is not met. |
| Vestige | 3 | When one of your Vestige creatures is destroyed, the creature (of any suit) that replaces it in that lane during the Resupply gains +1000 ATK until it kills a creature (9.9). |
| Vestige | 4 | At the start of each Resupply, each of your Vestige creatures heals 1400 DEF, up to its base DEF. Destroyed creatures are not healed. |
| Vestige | 5 | When one of your Vestige creatures is about to be destroyed, it is not destroyed and goes back to full DEF. During the Resupply, if the card is still in its lane, it is destroyed. The effect then stays switched off until, after a Resupply, you again have fewer than 5 Vestige creatures in play. Replaces the effect of Tier 3. |

## 8. Declaration Phase

> **In short:** each attacker targets the opposing creature in front of it. If there is nobody in front, it searches to the right and, after lane 5, starts again from lane 1.

1. Each attacker declares a target: the opposing creature in the opposite lane.
2. If the opposite lane is empty (or its creature cannot be a target, for example because it is destroyed), the attacker checks the opposing lanes starting from the number of its own and going up, in a circle. The target is the first non-destroyed opposing creature it finds.
> **Example.** An attacker in lane 4 checks the opposing lanes 4, 5, 1, 2, 3, in this order.
3. If no opposing lane holds a non-destroyed creature, the attacker has no target: it does not attack and deals no damage to the opposing player.
4. The targets stay the declared ones for the whole combat. If the target is destroyed before the blow, the attacker does not change target and does not attack (9.4).

## 9. Combat Phase

> **In short:** first the creatures with their target in front strike all together (Cycle 1), then the others, one at a time (Cycle 2). A blow's damage is effective ATK minus the target's reductions. A killing blow carries the excess damage over to the opponent's life: the spill.

1. An attacker's effective ATK is its current ATK with the subfaction advantage against the defender (3.4):
    - If the attacker is strong against the defender, its effective ATK is multiplied by 1.1.
    - If the attacker is weak against the defender, its effective ATK is multiplied by 0.9.
    - Otherwise effective ATK equals current ATK.
    Effective ATK is never below 0: a creature with no ATK deals no damage and does not heal its target.
2. An attacker deals the defender damage equal to its effective ATK, reduced by the defender's damage reductions (for example Shield). The defender's DEF goes down by the amount of damage dealt. Reductions apply in this order:
    - first the flat ones, which take a number off the damage;
    - then the percentage ones, which multiply with each other and in total never take off more than 30% of the damage;
    - finally the result is rounded down.
3. At the start and at the end of combat the effects that trigger at those moments resolve.
4. **Cycle 1.** Each attacker whose target is in the opposite lane strikes, all at the same moment. Before the blows, every «when it attacks» and «when it is attacked» effect of the cycle's attacks resolves, so the bonus an attacker gives another creature already applies to every blow of the cycle, and no blow sees the effects of another blow. Each blow is worked out from the situation at the start of the cycle, so a creature destroyed in this cycle still deals its blow. In this cycle a creature can be attacked only once.
5. **Cycle 2.** Then each attacker that has not attacked yet attacks, one at a time. Each attack takes effect at once: later attacks find the DEF left by the earlier ones. The order follows the attacker's lane, from lowest to highest; in the same lane the Artificial Powers attack first, then the Human Resistance, and with the same faction player A first. An attacker already destroyed, or whose target is already destroyed, does not attack.
6. **Spill.** If a blow kills its target, the attacker deals spill damage to the opposing player. Spill damage is worked out like this: damage dealt by the killing blow minus the target's DEF before the blow (at least 0), multiplied by the hand multiplier and rounded down. The damage dealt is effective ATK after the target's reductions (9.2). The suit synergies can change, for one attack, the DEF used and the multiplier (7.4); the modifiers of the multiplier multiply with each other.
> **Example.** An attacker with effective ATK 3000 strikes a target with no reductions that has 1800 DEF. The target is destroyed and 1200 damage is left over. With a hand multiplier of ×2, the spill takes 2400 points off the opponent's life.
7. If in Cycle 1 two creatures strike and kill each other, neither of them deals spill. In Cycle 2 spill is always normal.
8. If an effect redirects an attack, the redirected attack resolves in the same cycle as the original attack. In Cycle 1 it resolves after all the simultaneous blows, one at a time in the order of the attacks; in Cycle 2 it resolves when the original attack would have resolved.
9. **Kills.** A creature kills only when one of its blows in combat destroys an opposing creature. Only then do its «when it kills» effects trigger and the ones that last «until it kills» end (for example the bonus of the Vestige 3 synergy). A creature destroyed by an effect, even if the effect belongs to a creature, or an ally destroyed by a blow, is nobody's kill.

## 10. Resupply Phase

> **In short:** destroyed creatures go to the discard pile and each empty lane is filled from the deck. Spells drawn take effect at once; equipment waits for the next creature.

1. At the start of the Resupply the effects that trigger «at the start of the Resupply» resolve first, before the destroyed creatures are discarded. These effects do not touch destroyed creatures.
2. All the destroyed creatures go to their owner's discard pile. A creature saved by the Vestige 5 synergy that is still in its lane is destroyed now and goes to the discard pile.
3. Each player draws for their own empty lanes, from lane 1 to 5. The Artificial Powers draw first, for all their lanes, then the Human Resistance; with the same faction, player A first.
4. A creature drawn is put in the empty lane.
5. A spell drawn takes effect at once and is discarded; then the player draws another card for the same lane.
6. An equipment drawn stays pending until the next creature drawn in this phase, which receives it, and is then discarded; meanwhile the player draws another card for the same lane.
7. If the deck is empty, the empty lanes stay empty and the player goes on with fewer creatures. A pending equipment with no creature to receive it is lost.
8. If an effect kills a creature during the Resupply, that lane is filled before the end of the phase, again in lane order.
9. At the end of the Resupply the effects that depend on the number of creatures in play after the Resupply are checked (for example the reactivation of the Vestige 5 synergy).

## 11. End of Turn Phase

> **In short:** whoever is left with no creatures or with life at 0 or less loses. At the end of turn 50 whoever has more life wins.

1. A player who has no creatures in play (or has them all destroyed) loses the match.
2. A player with life at 0 or less loses the match. During the turn life can go below 0: defeat is checked only now.
3. If both players lose at the same moment, the match is a draw.
4. At the end of turn 50 the player with more life wins. If life is equal, the player with the better poker hand in the last Evaluation wins (7.2). If the hands are equal too, the match is a draw.

## 12. Stack

> **In short:** triggered effects wait on a stack and resolve from the last one in to the first. Nobody responds and nobody chooses: the order is always fixed.

1. The stack is the list of triggered effects waiting to resolve. An effect goes on the stack when it is triggered.
2. The stack resolves in LIFO order (Last-In-First-Out): the last effect in is the first to resolve.
3. If several effects trigger at the same moment, they go on the stack in this order: first those of the Artificial Powers, then those of the Human Resistance; for each player in lane order, from 1 to 5, and the player's own effects (such as the suit synergies) after those of their creatures. The effects of one creature go in in the order in which its abilities are written (first those of the card, then those of its equipment, then those other effects gave it, then the synergies of its suit), whatever the event that triggers them. If the two players have the same faction, player A comes first, then player B. Since the stack is LIFO, the effects of the Human Resistance resolve first.
4. The stack resolves when no more effects go in: after all the blows of Cycle 1, after each attack of Cycle 2 and after each card drawn or placed. Everything the blows trigger (destructions, kills, damage taken and dealt, spill, creatures that survived) goes on a single stack, in the order of point 3. The game goes on only when the stack is empty. There are no priorities and no responses: the players make no decisions.
5. An effect triggered while another resolves goes on top of the stack and resolves right after it.
6. If an effect's target is destroyed when the effect resolves, the effect does nothing.

## 13. Technical Rules

> **In short:** calculations use whole numbers rounded down, the only random thing is the shuffling of the decks, and every match can be watched again identically.

1. All calculations use whole numbers. Multipliers are written in per mille (×1.1 = 1100 per mille) and after each multiplication the result is rounded down.
2. The only random part of the match is the shuffling of the decks, at the start and at the end of the Setup, decided by the match's random seed. With the same decks and the same seed the match plays out identically: this is why every match can be watched again (replay).
3. Every order of resolution in the rulebook is fixed (in lane order, or simultaneous), never random.
4. A match can be watched again only with the version of the rules and data it was played with. Until version 1.0 rules and values may change; after the release a version no longer changes, and every change that can alter the outcome of a match creates a new version.
