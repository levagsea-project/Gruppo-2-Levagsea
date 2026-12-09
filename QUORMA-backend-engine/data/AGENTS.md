# data/: how to use the card-effect data files

> **Quick start.** Run `make validate` from the repo root (or `python3 validate.py .` in this folder). It must report 0 errors. Open balance questions are in `../docs/OPEN-DECISIONS.md` (not in the data: the rule pack files are hashed), decisions taken in `../docs/DECISIONS.md`.


`data/` holds the data-driven effect system for the card game (ruleset v1.0-beta, LEVAGSEA / QUORMA). Read this before editing or loading any JSON here.

All game text is in Italian (English in `labels/en.json` and the cards' `texts.en`). IDs, field names and this guide are in English. The numbers are the game's own, shown to players as they are (`2026-12-05-final-numbers`); balancing may still change them, and a change to a rule pack file bumps the engine version (`2026-12-08-engine-per-version`).

## 1. File map

| File | Role | Edit when |
|---|---|---|
| `vocab.json` | The vocabulary: constants, resolution classes, durations, conditions, effects, triggers, targets, target selection rules. Only the pieces live abilities use; the rest is in `parked/vocab.json`. Defines what can be expressed. | You need a new building block. |
| `keyword.json` | Keywords (Scudo, Perforante, …) as expansions into vocab pieces. Structure only, no balance numbers. | You add or change a keyword. |
| `evolutions.json` | Evolutions: one-shot wrappers that give a creature a keyword or an effect when a trigger fires. | You add or change an evolution. |
| `synergies.json` | The 12 suit-tier effects of ruleset 7.4 (3 / 4 / 5 creatures of a suit). | The ruleset's suit synergies change. |
| `balance.json` | All tunable numbers, rank eligibility, stat costs, simulation status, testing protocol. | You tune balance. |
| `subfactions.json` | The subfaction matrix (ruleset 3.4, lore section 08): faction, cycle, who each subfaction is strong and weak against. Structure only: the x1.1 and x0.9 numbers are in `balance.json` → `subfaction_advantage_permille`. | The matrix changes. |
| `ranks.json` | The rank ladder (Tier names, roles per rank and faction, naming rules) and `role_affinity`. Lore plus pool-generation hints, no rules. | You change the lore of the ranks. |
| `invalid-combinations.json` | Class rules per trigger, a description of the derived rules, and the few hand-written exceptions. | You find a combination that should be illegal. |
| `sets/<CODE>.json` | **One self-contained file per set**: the set it defines (`set_definitions`: exactly its own code, with its status; an import never changes an existing set), its `pack_types` (the packs sold for the set: code, price, slots per Tier, support slots, featured, and `on_sale`, optional and true when left out, false for a type that is not sold yet; created with the set, never changed by an import), its cards in the engine's card shape plus `sets` (the sets the card belongs to: its own, and any other set it is reprinted in; not to be confused with the `expansions` of an ability, which are (trigger, effect, target) tuples), and `texts`: the card text of every language (`card.<id>.name`, `card.<id>.flavour`, `set.<CODE>.name`, `set.<CODE>.description`, and `pack_type.<code>.name` for a pack type of the file, optional in every language; Italian is the fallback and must be complete, another language may be partial; card and set names are unique per language across all files). **Not bundled into anything and not rules**: a set file is catalogue content that an admin imports (`POST /admin/catalogue/import`), or that a deployment loads once into an empty database (`catalogue.bootstrap.path`: initial release, or rebuilding the database from zero). After that the database is the only truth, and later sets are added by an admin through the API or by importing a file (the repo does not have to hold them). `BASE.json` is **generated**: `tools/base-set/export_cards.py` writes the set definition and the cards from `docs/cards/card-effects.json` (and keeps the texts), `tools/base-set/export_card_texts.py` writes `texts.it` from the vault notes; do not edit it by hand. English comes later, as a `texts.en` table in the file. Written abilities have no stored text: the backend composes the sentence from `labels/` (`game.ability.*`). `validate.py` checks every file (checks 12 and 13). | The base set changes (edit `docs/cards/card-effects.json` or the vault, rerun the exporters), or you keep a new set in the repo for a deployment. |
| `parked/*.json` | Abilities, vocab entries and rules kept out of the game until needed (section 13). Same shapes as the live files. Not loaded by the engine, not bundled in the jar. | You park or restore an ability. |
| `profile/avatars.json` | The predefined avatar codes in display order (the first is every new player's avatar). Each is the id of a portrait the frontend draws (`Quorma/public/avatars/<code>.webp`) and has a name label `avatar.<code>`. Read by the backend at startup and by the frontend at build time; not rules, so it sits in a subfolder the engine does not bundle. `validate.py` checks the list (non-empty, unique, valid codes, a label each). | You add or remove an avatar (with its image in the frontend). |
| `labels/<locale>.json` | Player-facing text in Italian (`it`) and English (`en`): API error codes and base game vocabulary. Flat `"dotted.key": "text"`, `{name}` placeholders. Game terms use `game.<group>.<code in lower case>`, where the code is the language-neutral identifier the API and the MatchLog send (`game.faction.resistenza_umana`, `game.hand_type.high_card`). Keywords and Evolutions have `game.keyword.<id>.name|text|short` and `game.evolution.<id>.…` (the id as written, e.g. `K_SCUDO`; an ability whose text depends on an enum param has one key per value: `text.attacked`, `short.pct`), with the placeholders the backend fills from the card's params and `balance.json`; `validate.py` requires them in Italian, English may lack them (the backend merges a language over Italian). `game.ability.*` are the pieces the backend composes the sentence of a written ability from (triggers, effects with `.one` and `.many` forms, targets, durations, conditions, connectors); English may lack them. Suit synergies have their texts in `game.synergy.*`. | You add an error code or a game term, or a language. |

**Golden rule: structure lives in the structure files, numbers live in `balance.json`.** A designer should be able to retune the game by editing only `balance.json`.

## 2. Core concept: an expansion

Every keyword, evolution and synergy expands into one or more **expansions**: a (trigger → effect → target) tuple.

```json
{
  "trigger_id": "T0",
  "trigger_params": {},
  "effect_id": "E28",
  "effect_params": { "mode": "reduction_pct", "pct": "$param.x" },
  "target_id": "S1",
  "target_params": {},
  "duration": "D_Permanente",
  "conditions": [ { "id": "C4", "params": { "suit": "Vincolo", "level": 3 } } ],
  "class": "C"
}
```

- `trigger_id`: key in `vocab.triggers` (`T…`).
- `effect_id`: key in `vocab.effects` (`E…`).
- `target_id`: key in `vocab.targets` (`S…`).
- `duration`: key in `vocab.durations` (`D_…`).
- `conditions`: a list of `{id, params?}` evaluated in AND. An empty list means always true.
- `class`: the resolution class actually used: `C` (continuous), `T` (triggered, uses the stack), `R` (replacement, no stack), `I` (immediate, spells and gear only).
- Optional common parameters on any expansion: `max_triggers`, `once_per_turn`, `max_stacks`, `stack_key` (see `vocab.common_params`).

## 3. Value references

String values in params can point elsewhere. Resolve them before the engine uses them.

| Syntax | Resolves to |
|---|---|
| `$param.<name>` | The value written on the card instance, e.g. card has `{"id":"K_SCUDO","params":{"x":15}}` so `$param.x` = 15. |
| `$tune.<KEY>.<name>` | `balance.json` → `keywords[KEY]` or `evolutions[KEY]`. Looks in the card instance's `params` first (values written at pool creation, e.g. tier scaling; a card may write only the names its entry lists in `tier_scaled` or `per_card`, section 4), then in `params` of the balance entry, then at its top level (e.g. `max_stacks`). |
| `$tune.synergies.<TIER>.<name>` | `balance.json` → `synergies[TIER][name]`. |
| `-$param.<name>`, `-$tune.<KEY>.<name>` | The resolved integer, negated: a malus written with the number of a bonus (Slancio's DEF cost). |

Text placeholders such as `{reduction_pct}` or `{x}` in the labels (`labels/<locale>.json`, `game.keyword.*`, `game.evolution.*`) are filled from the keyword's card params or from `balance.json` → `display`. The structure files carry no player text.

## 4. Cards reference abilities

The cards are in the set files (`sets/<CODE>.json`, see section 1). The ability part of a card looks like this:

```json
{
  "keywords":   [ { "id": "K_SCUDO", "params": { "x": 15 } } ],
  "evolutions": [ { "id": "EVO_CRESCITA", "params": { "permille": 180 } } ]
}
```

- Slots (`balance.globals.card_ability_slots`): at most `keyword` (currently 3) distinct keywords and exactly one evolution per card. Keywords granted by an evolution don't use a slot. Several keywords on one card resolve in list order; each keeps its own `params`. The `evolutions` array holds at most one entry.
- **There are no copy limits; scarcity is per rank.** A deck has at most one creature per rank and suit, so any single rank appears at most 4 times in a deck. Every keyword and evolution has a `cap_class` in `balance.json`: `capped`, `limited` or `open`.
  - `capped` abilities (swingy ones such as Letale and Doppio Colpo, or ones that scale with copies such as Muro, Provocazione, Flessibile, Camaleonte) have exactly one `allowed_ranks` entry and `max_built_in` 4. Several capped abilities may share a rank (Letale, Doppio Colpo and Carnefice all sit on the Ace): the 4-card limit then applies to them combined, so a deck can have four Letale Aces, four Doppio Colpo Aces or any mix.
  - `limited` abilities are bounded by their own effect, so they may sit on 2 to `globals.limited_max_ranks` (3) ranks, normally within one Tier (Provocazione 7-8, Custode Q-K). `max_built_in` is then 8 or 12. Promote an ability from `capped` to `limited` only when its effect is conditional, one-shot or bounded; `../docs/OPEN-DECISIONS.md` lists the candidates.
  - `open` abilities have more than 3 allowed ranks (in practice all 13). Each carries an `intrinsic_limit` note explaining why it cannot be spammed (stacking mode, `max_stacks`, mitigation floor, adjacency, once-per-game).
  - An evolution that grants a capped or limited keyword inherits its ranks (Carnefice A, Vendetta J, Sentinella 7-8, Maturazione 3, Mimetico 2). Otherwise the cap could be bypassed.
- Rank does not decide the ability. An Ace may carry any open ability, and each (faction, rank, suit) has several versions (`pool_generation.variants_per_rank_suit`) with different abilities.
- Numeric values of open abilities are scaled by Tier at pool creation (`balance.json` → `tier_scaling`) and written to the card's `params`. The engine never reads Tiers.
- **What a card may write.** Besides the params its keyword or evolution declares (`params` in the structure file), a card may write only the numbers its `balance.json` entry lists in `tier_scaled` (scaled by Tier at pool creation) or `per_card` (chosen card by card, for example Insaziabile's `max_stacks` or Slancio's `cost_permille`). Every other number of the entry is the same on every card. Both lists name keys of the entry's `params`, and a name is in one of them, not both. `validate.py` (check 12, and check 8 for an E14 grant) and the engine (`AbilityBinder`) refuse any other name.
- **K_CONTA_COME is `open` on every rank, on purpose.** `limited` with every rank is refused by the validator (more than `globals.limited_max_ranks` ranks), and the base set uses it on ranks 5, 7, 10 and K. Limiting it is a balance choice for later, not a fix.
- Rank eligibility is checked when the **card pool is created**, not at deckbuilding.

## 5. Keywords vs evolutions

**Keywords** (`keyword.json`) are permanent rules on a creature. None of them is an evolution. They may have per-card parameters, declared in a `params` object, e.g. Scudo (X), Perforante (X), Sostegno (X). Variants that depend on a parameter use the `K_PARAM` condition (Scudo has a `pct` and a `flat` variant).

**Evolutions** (`evolutions.json`) are wrappers:
- The trigger is always `T_EVO`, with the real trigger in `trigger_params.trigger_id` (and its params in `trigger_params.trigger_params`).
- `max_triggers` is always 1: an evolution fires **once per card instance, per game**.
- The effect is either `E14` (grant a keyword, with `keyword_params`) or any other effect of class `T`.
- `name` is optional and used only for UI and logs. The key is the identity.
- Spira synergies count and amplify evolutions: Spira 3 counts triggered evolutions, Spira 4 multiplies their numeric values (including granted keyword parameters), Spira 5 forces the one-time trigger via `E17`.

Repeatable growth is **not** an evolution. Use a normal trigger plus `max_stacks` (see Insaziabile).

## 6. Synergies

`synergies.json` keys are `<SUIT>_<TIER>`, e.g. `VESTIGIO_5`. The `_schema` key is documentation: skip keys starting with `_` when loading.

- `instantiation`: `per_creature` makes one copy per creature of that suit for the controller (source = that creature). `per_player` makes one copy with the player as source.
- `replaces`: the listed synergies stop applying while this one is active (Frattura 5 replaces Frattura 4, Vestigio 5 replaces Vestigio 3).
- Tiers are cumulative: with N creatures of a suit, tiers 3 to N apply. The `C4` condition on each expansion enforces the threshold.
- The suit counts are fixed for the turn at Valutazione. Conditions written inside an effect are checked in real time.

## 7. Validation

`validate.py` in this folder implements these checks (run `python3 validate.py .`; exit code 1 on any error). It loads all the data files (`ranks.json` is optional) and, for every expansion in `keyword.json`, `evolutions.json` and `synergies.json`, checks:

1. **IDs exist** in the vocabulary (trigger, effect, target, duration, condition).
2. **Class**: the expansion `class` is allowed by `invalid-combinations.class_rules.trigger_allowed_effect_classes[trigger]` and is listed in `vocab.effects[effect].class`. For `T_EVO`, the inner trigger must itself be class `T`.
3. **Target kind**: some value of `effects[effect].target_kind` appears in `targets[target].kind` (`card` is also satisfied by `creature`).
4. **Trigger context**: if `targets[target].requires_context` is set, it must appear in `triggers[trigger].provides` (for `T_EVO`, use the inner trigger's `provides`).
5. **Duration**: `effects[effect].duration_mode` is `instant_only` (only `D_Istantanea`), `sustained_only` (anything except `D_Istantanea`) or `any`. Not checked for class `I`: the engine ignores the duration of an immediate effect, which applies for good (the base set writes `D_Istantanea` on an equipment's E2 and E3).
6. **Class `I` only effects** never appear in creature abilities.
7. **`combination_rules`**: a rule matches when all its non-null fields match (`null` means any, a list means any of). Rules with `allowed_triggers` or `allowed_classes` are whitelists: the effect is legal only with those triggers or classes. `with_param` limits a rule to expansions that write that effect param (IC014: E1 `scale_by` only in class C). A match means the expansion is invalid.
8. **Keyword grants**: an `E14` must name an existing keyword, include its required params, and not include unknown ones.
9. **References**: every `$tune.*` resolves in `balance.json` and every `balance_ref` exists.
10. **No keyword uses `T_EVO`.**
11. **Reach**: a creature target must be found in the class of the expansion, `targets[target].reach_classes`: `C` if a continuous effect reaches it, `T` if a triggered effect chooses it when it resolves. The engine checks the same at bind time, for the abilities cards write inline, and a test keeps `reach_classes` in step with the `Target` classes.

An id that exists only in `parked/` fails check 1 with a message saying where to restore it from. The validator also checks that no id is both live and parked, and prints the next free id of each kind.

12. **Set files** (`sets/<CODE>.json`): a file defines exactly its own set (`set_definitions` is its file name) and every card of the file is in that set; every pack type is of that set, with a price above 0 and slots that the file's cards can fill (each Tier with slots has a creature of that Tier, support slots have a spell or an equipment); ids unique, and a card written in two files (a reprint) has the same definition in both; every set a card names is defined by some file; the card fields the engine schema knows plus `sets`, the id looks like `<SET>-RES-...` or `<SET>-AI-...` and agrees with the subfaction's faction, a creature may have no ability (a vanilla creature), a spell or an equipment needs at least one (`2026-11-19-vanilla-creatures`), every ability is a live keyword or evolution (required and allowed params, rank within `allowed_ranks`, no duplicates, within `card_ability_slots`) or a list of expansions that passes checks 1-9. For a spell or equipment, and for any ability written on a card, the target context is checked only for class `T` and a continuous spell effect may aim at a selection (S33-S40), as the engine does (`EffectRegistry`).

13. **Card text** (`texts` of each set file): `texts.it` exists and has a name and a flavour for every card of the file and a name and description for its set; no language has unknown keys or empty strings; another language keeps the Italian `{placeholders}` and may be partial; a name is unique in its language across all the files.

The structure files are meant to pass all the checks with zero errors. Run the validator after every change. It also checks the cap model and `ranks.json`, checks that the expected suit and role match of the draw meets `pool_generation.fit_targets` (60% and 40%; a tier that misses a target is a warning: today only Vincolo Tier 3 misses the role target), and prints theme-coverage warnings (section 10); warnings never fail the run.

## 8. How to add things

**New keyword**
1. Reuse existing vocab where possible; otherwise add vocab first (below).
2. Add the entry to `keyword.json` with `name`, `class`, `balance_ref`, optional `params`, `expands_to`, and its labels `game.keyword.<id>.name|text|short` in `labels/it.json` (and `en.json`).
3. Add the matching entry to `balance.json` → `keywords` with `allowed_ranks`, `max_built_in`, `stat_cost_pct`, `family`, `favours`, `params`, `display`, `sim`.
4. Validate.

**New evolution**
1. Add to `evolutions.json` using `T_EVO`, with the real trigger inside `trigger_params`.
2. Add to `balance.json` → `evolutions`.
3. Validate.

**New vocab piece**
- New effect: give it `class` (list), `target_kind`, `duration_mode`, `params`, and a precise description. Use the next free ID printed by `make validate` (`next free E id`, currently `E65`); it counts parked IDs too. Never renumber or reuse IDs.
- New trigger: give it `class`, `uses_stack`, `provides`, and add it to `class_rules` (next free `T` id from `make validate`, currently `T40`).
- New target: give it `kind` and `requires_context` (use `null` if none), and for a creature target `reach_classes` (`C`, `T` or both, see check 11).
- Replacement effects (`R`) must have a trigger that can express the moment ("sta per…"). If none exists, add one.

**New illegal combination:** add to `invalid-combinations.json` → `combination_rules` only if it cannot be derived from the metadata (loops, cascades, timing).

## 9. Balance workflow

Targets (from ruleset Appendix D): every build between 44% and 56% average win rate (high card at 42% or better), 7 to 10 turns per match, no single effect worth more than about a 5% stat edge.

1. Prefer **percentage** values to flat ones (flat effects hurt low-ATK builds). Percentages are per-mille or percent as named by the param.
2. Control power with `allowed_ranks` first, then `stat_cost_pct`, then numeric params, then rework.
3. Run the five-build matrix (stats only, pair-heavy, straight-window, one-suit, high card) with and without the ability, per main faction, then cross-faction with the subfaction matrix on.
4. Record the result in the entry's `sim` block (`status`, `ruleset_version`, `date`, results). `status: "untested"` means the numbers are guesses. Before 1.0 `ruleset_version` names the stage (`1.0-alpha`, `1.0-beta`) for every run, so it means "tested during alpha" or "during beta", not "tested on this exact data": write the rule pack hash in the balance notes when it matters.
5. Mitigation is multiplicative and floored at `globals.mitigation_floor_permille` (700 = at most 30% total).
6. Read `../docs/OPEN-DECISIONS.md` before changing related abilities. These are unresolved design questions.

## 10. Suit themes and pool generation

Suits are narrative principles, not locked ability lists (lore v2.0, section 06). Thematic fit comes from two layers: the synergy tiers (table-level engine) and the card pool (fuel).

- `balance.json` → `suit_themes` maps each suit to theme tags: Vincolo `adjacency`, Frattura `breakthrough`, Spira `adaptation` + `growth`, Vestigio `persistence`.
- Every keyword and evolution in `balance.json` carries a `themes` list. Tags are metadata for pool generation and lint only; the engine ignores them.
- `balance.json` → `pool_generation` (placeholders): a draw procedure picks each ability at card-pool creation. With probability `themed_draw_pct` the candidates are limited to abilities sharing a theme with the card's suit, then with probability `role_draw_pct` to the Tier's `role_affinity` (see `selection_procedure`; each step is skipped when it would leave no candidates). `evolution_slot_fill_pct` fills the Evolution slot more often on Spira cards. `evolution` is a mechanism, not a theme tag: Spira's pull on Evolutions lives in the slot fill, so the suit theme can still tell Evolutions apart; `theme_match_stat_cost_pct` taxes abilities that match their suit's themes, because they stack with the synergy.
- A suit's tiers must still pay off in a deck that only splashes the suit. Tier 4 of Vincolo was rewritten for this reason: it required a non-attacking Vincolo, which is inert in the hands built around Vincolo (Colore, Quattro dello stesso seme).
- `balance.json` → `synergy_health` defines telemetry thresholds. A tier that is rarely active or rarely decisive is thematically dead.
- The validator warns when a suit has ranks with no eligible themed ability. Generation then falls back to unthemed abilities; fix the gaps by adding abilities, not by loosening tags.

## 11. Rank ladder (lore)

`ranks.json` gives each rank a role: 2 to 6 are anonymous troops (gregario, squadra, mezzo, reparto, unità attrezzata), 7 to 10 are specialists and veterans, J/Q/K are named lieutenants and the Ace is the faction's main character, its big gun. The ladder is lore: it adds no rules, and Tiers keep the meaning given in ruleset 4.2.2.

- `role_affinity` lists the abilities each Tier favours at pool creation (`pool_generation.role_draw_pct`). It is a bias, not a limit.
- Each faction's Aces face the other faction's Aces in the narrative only. In play the target depends on the lane.
- The names and characters in `ranks.json` were approved on 2026-12-07 (`status`).

## 12. Conventions and gotchas

- **Math is integer or fixed-point.** Multipliers are in per-mille (1200 = ×1.2) and results are floored. Modifier order: additive first, then multiplicative, then rounding, then "set value" effects last (Golden Rule 2).
- **Determinism.** Every resolution order is fixed (lane order, Potenze Artificiali before Resistenza Umana, never random). Stack is LIFO.
- **Replacement ties (class R):** lowest lane first, then Potenze Artificiali first, then keywords before suit synergies.
- **Evolutions and Spira 5:** Spira 5 forces an evolution only if its single trigger is not yet spent.
- **Card text overrides the ruleset** (Golden Rule 1), so the engine must not "correct" an ability that contradicts the base rules.
- **Do not hide logic in the engine.** Behaviour like Custode's delayed destruction is expressed as data (`E12.then`, `E12.lockout`, condition `C24`).
- **Names:** use the Italian faction and subfaction names exactly as in the ruleset (e.g. SEKTAC, MEROZYN, EFFRIX, YLMOR, Adattati, Spezzasigilli, Portanome, Segnaterra).
- **Subfaction relations are reciprocal and only exist between the two factions.** Two subfactions of one faction are neutral (1000). `validate.py` checks reciprocity, the two rings of four, and that `balance.json` has `strong` above 1000 and `weak` below it. The cycle ids are `MONDO` and `IDENTITA`; display names follow the lore ("Il Mondo", "L'Identità").
- **All cards write abilities the same way** (decision `2026-11-07-cards-share-abilities`). A creature, a spell and an equipment each have an ordered list of abilities. An ability is a reference to a keyword or evolution by id with the card's own params, or a whole effect written as expansions, and any card may have either. Spells and equipment differ only in when they fire (on draw, class `I`) and in which targets apply (none that need a trigger's context).
- **Spells and equipment have no data files or balance sections of their own** (`2026-12-01-packs-and-support-cards`). The base set's 46 are written in `docs/cards/card-effects.json` and the engine resolves their effects; they share one tier (no rarity) and use the same abilities as creatures, whose numbers are in `balance.json`. Their vocabulary (class `I` effects, `card_contexts`) is live.
- **Abilities the form policy writes on the card** (`form: inline` in `docs/cards/card-effects.json`) have no entry here: a card writes their expansions with its own numbers, an Evolution keeps its `T_EVO` wrapper (`2026-11-17-base-set-engine`). `tools/base-set/export_cards.py` writes the base set as engine cards.
- **No effect may depend on player input or information.** Players decide nothing during a match, so an effect that only reveals information or needs a choice does nothing. `E50` (reveal top card) was removed for this reason and replaced by `E57` (discard the top cards of a deck). Never reuse the `E50` ID.

## 13. Parked data

Only what the engine resolves is live. Everything else waits in `parked/`, unchanged, so it can come back or serve as a model for new abilities.

| File | Holds |
|---|---|
| `parked/keyword.json`, `parked/evolutions.json` | The parked abilities, same shape as the live files. |
| `parked/balance.json` | Their `keywords` / `evolutions` entries (numbers untouched). |
| `parked/vocab.json` | Vocab entries no live expansion reaches, per section; whole sections that only serve parked features (`evolution_rules`, `evolution_schema`, `card_contexts`); `_original_section_text` with the full wording of live notes that were trimmed because they named parked IDs. |
| `parked/invalid-combinations.json` | Class rules of parked triggers and the combination rules that can only match parked IDs. |
| `parked/ranks.json` | The parked `role_affinity` entries per Tier. |

- **IDs stay reserved.** A parked ID keeps its number and is never reused. New IDs continue after the highest live or parked one (`make validate` prints them).
- **Never shipped.** The engine reads only the top-level `data/*.json`, and `game-engine/pom.xml` excludes `parked/**` from the jar.
- **Restoring an ability:** move its entry from `parked/keyword.json` (or `evolutions.json`) and its `parked/balance.json` entry back; move back every vocab entry it uses, following nested references (for example `E56` uses `E28`, `E12` uses `C24`), and for each restored trigger its `class_rules` line; move back any combination rule or role affinity that applies again (and any open question about it into `../docs/OPEN-DECISIONS.md`); restore the original section text if the trimmed note becomes true again. Then `make validate`: a missing piece fails check 1 and names the parked file it is in. Add a `DECISIONS.md` and `CHANGELOG.md` line.
- **Parking an ability:** the reverse. Move only vocab entries that no live keyword, evolution or synergy still reaches.
