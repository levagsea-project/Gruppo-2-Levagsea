# Golden files

Each folder is one match: `input.json` must give exactly the bytes of `expected-log.json` (`GoldenTest`). The numbers in an expected log are worked out by hand from the rulebook (`docs/rules/regolamento-v1.0-alpha.md`), never taken on trust from the engine. A golden file changes only when a rule changes on purpose (`game-engine/AGENTS.md`).

## Hand calculations

Every creature below has no ability, subfaction advantage is neutral (Adattati against SEKTAC, 9.1), and each side has fewer than three creatures of a suit, so no synergy applies. Decks have one or two cards, so setup puts every card in play and later refills find empty decks (10.7). The shuffle decides only which lane each card takes (`draw_order` in the header).

| Scenario | Board | Worked out | Result |
|---|---|---|---|
| `life-zero-exact-spill` | A: RU-FRA-9, ATK 13000. B: PA-VES-3 (lane 1) and PA-VES-5 (lane 2), ATK 0, DEF 1000 | Turn 1, Cycle 1: A hits PA-VES-3 for 13000 against 1000 DEF; spill (13000 − 1000) × 1000 / 1000 = 12000 (9.6, Carta alta ×1). B's attacker is PA-VES-5 (rank 5 beats 3, 7.3.1); lane 2 has nothing opposite, so it searches 2, 3, 4, 5, 1 and attacks A in Cycle 2 for 0 (8.2, 4.2.4). B's life 12000 − 12000 = 0 | A wins, life at 0 or less with a creature still in play (11.2): `LIFE_ZERO`, turn 1 |
| `turn-50-life` | A: RU-FRA-9, ATK 4000. B: PA-VES-3 (lane 1, DEF 1000) and PA-VES-5 (lane 2, DEF 1 000 000), both ATK 0 | Turn 1: A kills PA-VES-3 in Cycle 1, spill (4000 − 1000) × 1 = 3000, B at 9000. Turns 2-50: A's target search reaches lane 2 (Cycle 2), 4000 damage a turn, never a kill: DEF 1 000 000 − 49 × 4000 = 804 000 after turn 50. B deals 0 every turn | A wins on life at the end of turn 50, 12000 against 9000 (11.4): `TURN_50_LIFE` |
| `turn-50-hand` | A: RU-FRA-9, B: PA-VES-5, both ATK 0, DEF 1000 | 50 turns of opposite-lane attacks for 0 damage; no creature dies, both lives stay 12000 | Equal life; last Evaluation Carta alta 9 against 5 (7.2.2): A wins, `TURN_50_HAND` |
| `turn-50-draw` | A: RU-FRA-7, B: PA-VES-7, both ATK 0, DEF 1000 | As above | Equal life, equal hands (suits never break a tie, 7.2.6): `DRAW`, `TURN_50_DRAW` |

The four below cover readings decided on 2026-12-02 (`2026-12-02-engine-readings`). Each ends in turn 1, the decks hold only the creatures shown, and the seed is chosen so the shuffle puts them in the lanes written. Each scenario would play differently under the old reading, which the last column says.

| Scenario | Board (lane: card) | Worked out | Result | Before |
|---|---|---|---|---|
| `def-bonus-ends-destroys` | A 1: RU-FRA-5, ATK 0, DEF 1000, at the start of Cycle 1 +2000 DEF until the end of Combat. B 1: PA-VES-5, ATK 2500, DEF 5000 | Carta alta both, one attacker each. Start of Cycle 1: DEF 1000 + 2000 = 3000. Cycle 1: B deals 2500, DEF 500; A deals 0. End of Combat: the bonus ends, 500 − 2000 = −1500, destroyed (4.2.6, `def_bonus_lost`) | Refill discards it, deck empty: A has no creature at the End of turn, B wins, `NO_CREATURES` (11.1) | DEF stopped at 1, the match went on |
| `effect-kill-is-no-kill` | A 1: RU-VES-2 (DEF 500), 2: RU-FRA-9 (ATK 4000, Insaziabile, Furia cieca 600 inline), 3: RU-SPI-3 (DEF 500). B 1: PA-VES-5, ATK 0, DEF 1500. Seed 4 | Carta alta: A's attacker is the 9 in lane 2; nothing opposite, so it attacks B's lane 1 in Cycle 2 (8.2). B's 5 hits A's lane 1 for 0 in Cycle 1. The 9 kills: spill (4000 − 1500) × 1000 / 1000 = 2500, B at 9500. T19: Insaziabile enters first (written first), Furia cieca second, so Furia cieca resolves first: 600 to the adjacent ally in the lowest lane, the 2 in lane 1, 500 − 600 = −100, destroyed. That is an effect's destruction of an ally: no T19 (9.9). Then Insaziabile: +150 per mille of 4000 = 4600, stack 1 | B has no creature: A wins, `NO_CREATURES` | The ally's death was a kill: Insaziabile again (stack 2) and Furia cieca on the 3 in lane 3 |
| `one-stack-after-blows` | A 1: RU-FRA-5 (ATK 13000, when it kills +100 ATK), 2: RU-SPI-5 (ATK 100, when damaged +200 ATK). B 1: PA-VES-9 (ATK 100, DEF 1500), 2: PA-VIN-9 (ATK 1000, DEF 50000). Seed 2 | Pair against pair (×1,15), two attackers each, all in Cycle 1. A's lane 1 kills: spill (13000 − 1500) × 1150 / 1000 = 13225, B at −1225. B's lane 2 deals 1000 to A's lane 2 (DEF 8000), which survives. One stack (12.4): lane 1's T19 enters first, lane 2's T13 second, so lane 2 resolves first (100 → 300 ATK), then lane 1 (13000 → 13100) | B's life at 0 or less: A wins, `LIFE_ZERO` | Every destruction trigger first: lane 1 before lane 2 |
| `cycle1-attack-bonus` | A 1: RU-FRA-5 (ATK 13000, when it attacks +1000 ATK to the adjacent ally in the lowest lane until the end of the turn), 2: RU-SPI-5 (ATK 1000). B 1: PA-VES-9 (DEF 1500), 2: PA-VIN-9 (DEF 2000), both ATK 0. Seed 2 | Pair against pair, all in Cycle 1. Lane 1's T6 resolves before the blows (9.4): lane 2 at 2000. Blows: lane 1 kills B's lane 1 (spill 13225); lane 2 deals 2000 to DEF 2000, 0 left, killed, spill 0 | B has no creature (and life −1225; 11.1 is checked first): A wins, `NO_CREATURES` | Unchanged: the reading was confirmed; the file keeps it fixed |

These four were also compared turn by turn (Evaluation, targets, cycles, damage, DEF, spill, life, result) against an independent reading of the rules for boards without abilities, written apart from the engine.

## What the files cover

| Rulebook | Covered by |
|---|---|
| End by no creatures (11.1) | `all-four-keywords`, `setup-inline-cycle2-insaziabile` |
| End by life at 0 or less (11.2) | `life-zero-exact-spill` |
| Both lose: draw (11.3); Cycle 1 mutual kill, no spill (9.7) | `mutual-kill-flat-scudo` |
| Turn 50 by life, by hand, draw (11.4) | `turn-50-life`, `turn-50-hand`, `turn-50-draw` |
| Empty lanes, target search in a circle, Cycle 2 (8.2, 9.5) | `life-zero-exact-spill`, `turn-50-life`, `setup-inline-cycle2-insaziabile` |
| Empty deck at Refill (10.7) | every scenario |
| Spells and set-aside cards in Preparazione (5.4, 4.3) | `setup-inline-cycle2-insaziabile` |
| Keywords Scudo, Perforante, Traboccante, Insaziabile; an inline ability | `all-four-keywords`, `mutual-kill-flat-scudo`, `setup-inline-cycle2-insaziabile` |
| DEF at 0 when a bonus ends (4.2.6), `def_bonus_lost` | `def-bonus-ends-destroys` |
| Only a combat kill of an enemy is a kill (9.9); two abilities of one card in written order (12.3) | `effect-kill-is-no-kill` |
| What the blows set off enters one stack (12.4) | `one-stack-after-blows` |
| «Quando attacca» effects of Cycle 1 before the blows (9.4) | `cycle1-attack-bonus` |

**Still without a golden.** A change that alters an outcome needs a new version (`docs/rules/VERSIONING.md` section 4), and only a golden shows that it does, so these gaps matter:

- Every poker hand other than Carta alta, its attackers and its spill multiplier (7.1-7.3); ties between hands of the same type (7.2).
- Subfaction advantage, strong ×1,1 and weak ×0,9 (9.1).
- The twelve suit synergy tiers (7.4).
- Equipment (4.4, 10.6), a refill that draws a spell or equipment mid-match (10.5-10.6), and an equipment lost for lack of a creature (10.7).
- Redirected attacks (9.8); Cycle 2 with several attackers in lane order (9.5).
- Several effects of both players triggered together on the stack (12.3: Potenze Artificiali first).
- Evolutions and the remaining keywords.
