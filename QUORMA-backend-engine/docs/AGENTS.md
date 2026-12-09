# docs/: agent guide

## Layout

| Path | Content | Status |
|---|---|---|
| `rules/` | Ruleset (Regolamento v1.0-beta) as Markdown, and its English translation `rulebook-v1.0-beta.md` | **Authoritative source** (the Italian file; the English one follows it, same numbering). Contains the Vincolo 4 correction of 2026-11-01. The PDF in `pdf/` predates it. The backend serves the highest `regolamento-v*.md`, or its translation of the same version for `Accept-Language: en` (`GET /ruleset`) and `RulesetConsistencyTest` fails the build when its numbers disagree with `data/`. |
| `lore/` | LEVAGSEA lore dossier v2.0 as Markdown | Put the original source here when available. |
| `architecture/` | Architecture proposal (`Proposta Architettura.md`) | Same. |
| `pdf/` | External PDF exports for humans to share | **Read-only.** Never edit. Not an export copy of a `.md` in this folder. |
| `rules/VERSIONING.md` | How versions work: development until 1.0, the release steps, immutable releases after it, one engine image per version for replays | **Approved** 2026-11-29 (`2026-11-29-versioning-policy`); the engine per version is built since 2026-12-08 (`2026-12-08-engine-per-version`). |
| `rules/CHANGELOG.md` | Short list of every change to rules, data and engine behaviour | Add a line with every rule change. |
| `cards/card-effects.json` | The base set's cards and abilities: the source `tools/base-set/export_cards.py` turns into `data/sets/BASE.json` | Edit it, then rerun the exporter. |
| `glossario-it-en.md` | The team's official IT/EN glossary and localisation rules (Italian): the English names of factions, subfactions, suits, keywords, Evolutions and some card titles | **Authoritative** for every English name the game shows (`data/labels/en.json`, the cards' `texts.en`, `rules/rulebook-*.md`). A new or changed English name goes here first, agreed with the team, then into those files together. |
| `DECISIONS.md` | Design decisions taken, with their reason and status. One row per topic; a rule the rulebook, a guide or the code already states is not repeated | Committed only (rejected kept). |
| `KNOWN-ISSUES.md` | Contradictions, gaps, items to fix | Add before guessing. |
| `OPEN-DECISIONS.md` | Open balance and design questions, waiting for a simulation or the team (Italian) | Read before changing an ability or a number; a settled one moves to `DECISIONS.md`. |

Agents read Markdown far better than PDFs. Prefer `rules/`, `lore/`, `architecture/`, and never read `pdf/` unless nothing else exists.

## Conventions for PDF export copies

- A PDF or TXT file in the **same folder as a `.md` source** (for example `Proposta Architettura.pdf` next to `Proposta Architettura.md`; `rules/regolamento-v1.0-alpha.pdf` is an export of the alpha text) is an **export copy for humans to share and read**, generated from the `.md` and may go stale or lose formatting.
- **Agents must always use the `.md` file.** Ignore same-folder PDF and TXT export copies for any agent work. This rule applies across `docs/`.
- `pdf/` holds **external PDF exports** (for example `lore-levagsea-v2.0.pdf`) that are not export copies of a `.md` in the same folder. These are for humans to read; agents do not use them as source material and never edit them.

## Authority

- Ruleset: authoritative for turn structure, hands, spill, tiers, deck limits. Its numbers are the game's own (`2026-12-05-final-numbers`); a number in `[brackets]` would mark a value not yet set.
- Lore: authoritative for names, factions, doctrines. The doctrine cycles give *narrative reasons* for matchups, but do not add abilities by themselves (the dossier says so explicitly).
- Architecture: a proposal. Decisions taken since are in `DECISIONS.md`, open points in `KNOWN-ISSUES.md` and `OPEN-DECISIONS.md`.

## Writing rules

- Italian for anything players will read, English for anything developers will read.
- Keep the Italian faction and subfaction names exactly as written. In English, use only the names of `glossario-it-en.md` (one name per thing: Landmarkers, never Waymarkers); proper names (QUORMA, the AI codes, people, places) are never translated.
- Do not assign AI subfactions to planetary sovereigns or alliances: the dossier lists this as open.
- When you change a rule in `data/`, change the ruleset in `rules/` in the same change (`RulesetConsistencyTest` fails the backend build when its numbers disagree with `data/`) and add a line to `rules/CHANGELOG.md`.

## Glossary

| Italian | English |
|---|---|
| Valutazione | Evaluate (hand + suit counts) |
| Dichiarazione | Declare (targets) |
| Combattimento / Ciclo 1 / Ciclo 2 | Combat / Cycle 1 / Cycle 2 |
| Rifornimento | Refill |
| Fine del turno | End of turn |
| corsia | lane (5 per player) |
| mano (di poker) | hand (poker hand) |
| traboccamento / spill | overflow damage to the player after a kill |
| seme | suit: Vincolo (Bond), Frattura (Fracture), Spira (Spiral), Vestigio (Vestige) |
| rango | rank (2-10, Jack, Queen, King, Asso) |
| Tier | Tier 1 = 2-6, Tier 2 = 7-10, Tier 3 = J/Q/K, Tier 4 = Ace |
| Resistenza Umana | Human Resistance |
| Potenze Artificiali | Artificial Powers |
| sottofazione | subfaction: Adattati (The Adapted), Spezzasigilli (Sealbreakers), Portanome (Namebearers), Segnaterra (Landmarkers); SEKTAC, MEROZYN, EFFRIX, YLMOR keep their code, with the epithets Senzaeco (Echoless), Franti (Fractured), Malscritti (Miswritten), Incompiuti (Unfinished) |
| magia / equipaggiamento | spell / equipment |
| pila | stack (LIFO) |
| Evoluzione | Evolution (one-shot ability that fires once per card per game) |
