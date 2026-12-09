# QUORMA: agent guide (root)

Digital, deterministic collectible card game. Two factions (Resistenza Umana, Potenze Artificiali), eight subfactions, four suits. Players make **no decisions during a match**: same decks + same seed = same match (Regola d'Oro 0).

This repo covers the Software team's perimeter (data, engine, backend, and the `assistants/` service) plus the project docs. The frontend belongs to the Web team and talks to the backend only through the Swagger/OpenAPI contract.

## Repo map

| Folder | What | Read first |
|---|---|---|
| `data/` | The card-effect system: vocabulary, keywords, evolutions, suit synergies, balance numbers, rank ladder, validator | `data/AGENTS.md` |
| `game-engine/` | Pure Java 25 deterministic simulation core. **No Spring** (enforced in its pom). Tested with plain JUnit | `game-engine/AGENTS.md` |
| `engine-service/` | Spring Boot 4.1.x HTTP wrapper around `game-engine`, runs in a Docker container (port 8081) | `engine-service/AGENTS.md` |
| `backend/` | Spring Boot API, PostgreSQL, economy, decks, trades, replays, telemetry | `backend/AGENTS.md` |
| `assistants/` | A Python service (package `lorekeeper`): an archivist over the lore vault and l'Arbitro over the rules and the game text, plus a bring-your-own-key chat page in `web/`. Builds its rules pack from the backend's public endpoints; Quorma's rules page imports its chat from `web/src` | `assistants/AGENTS.md` |
| `docs/` | Ruleset, lore, architecture proposal, decisions, known issues | `docs/AGENTS.md` |

Working in a subfolder? Its `AGENTS.md` adds to this file. `CLAUDE.md` files only import the matching `AGENTS.md` (`@AGENTS.md`) so Claude Code and other agents read the same text.

## Source of truth

1. **Rules and numbers:** `docs/rules/` (ruleset v1.0-beta, Italian; `rulebook-v1.0-beta.md` is its English translation, and the Italian text applies) for turn structure, hands, combat and suit synergies. `data/` is the machine-readable implementation of the abilities and synergies. The two must agree. If they differ, log it in `docs/KNOWN-ISSUES.md` and ask; never silently change either one.
2. **Names and lore:** `docs/lore/`; English names: `docs/glossario-it-en.md`. `data/ranks.json` (the rank ladder) is approved since 2026-12-07.
3. **Architecture:** `docs/architecture/` is a proposal. Decisions taken since are in `docs/DECISIONS.md`.
4. The numbers in the rulebook and `data/` are the game's own, shown to players as they are (`2026-12-05-final-numbers`): balancing may still change them, and every change goes in `docs/rules/CHANGELOG.md`. A number in square brackets would mark a value not yet set; the rulebook has none.

## Non-negotiables

- **Determinism.** No clocks, no unseeded randomness, no unordered iteration affecting results, no floating point. Details in `game-engine/AGENTS.md`.
- **Integer math.** Multipliers are per-mille (1200 = ×1.2). Results are floored. Modifier order: additive, then multiplicative, then rounding, then "set value" effects (Regola d'Oro 2).
- **Structure vs numbers.** Structure lives in `data/*.json` (except `balance.json`); numbers live in `data/balance.json`. A designer must be able to retune the game by editing only `balance.json`.
- **No hidden logic.** Behaviour that can be data (for example Custode's delayed destruction) is data, not engine code.
- **Never renumber or reuse vocabulary IDs** (E…, T…, S…, C…).
- **Card text overrides the ruleset** (Regola d'Oro 1). The engine must not "correct" an ability that contradicts the base rules.

## Line endings

Every text file uses **LF**, on every OS, including Windows checkouts. `.gitattributes` (repo root) enforces it (`* text=auto eol=lf`) and `.editorconfig` tells editors. Do not set per-file CRLF. If Git ever shows a whole file as changed after a pull, run `git add --renormalize .` and check `git diff --cached --stat` before committing.

## Language

Game text, card names, lore and faction names are **Italian**, spelled exactly as in the ruleset (SEKTAC, MEROZYN, EFFRIX, YLMOR, Adattati, Spezzasigilli, Portanome, Segnaterra). Their English forms, where the game is shown in English (`data/labels/en.json`, the cards' `texts.en`, the English rulebook), follow the team's IT/EN glossary, `docs/glossario-it-en.md` (decision `2026-12-07-english-names`): Human Resistance, Sealbreakers, Bond and so on, keywords and Evolutions translated too (Shield, First Strike); identifiers never change. Code, identifiers, JSON keys and agent guides are **English**. Commit messages are **Italian**.

## Commands

```
make validate     # validates all data files; must show 0 errors before any commit touching data/
make engine-test  # game-engine unit tests (needs Maven + JDK 25)
make test         # every test of every module (the backend integration tests need Docker running)
make engine-image # builds the engine image tagged with the engine version (the pom version); the build refuses a wrong tag
make up           # docker compose up --build, with the engine image tagged with the engine version
docker compose up --build   # postgres + engine-service + backend + lorekeeper (chat page on 127.0.0.1:8090)
docker compose --profile embeddings up --build   # the same, with an Ollama sidecar for the lorekeeper's embeddings (pulls bge-m3, about 1.2 GB, once)
python tools/db/quorma_db.py dump                # optional: plain SQL dump into db-export/ (git-ignored); restore FILE --yes loads one (make db-dump, db-restore)
```

`quorma_db.py` (Python 3.9+, Windows and Linux) only dumps and restores: it reaches PostgreSQL through `docker compose exec` (no published port, no local psql), `-f <file>` for another stack, and `restore` stops the backend, loads the dump in one transaction and starts the backend again with `start` (never `up`, which would recreate the engine without `ENGINE_VERSION`).

**Python is optional for running the stack** (decision `2026-12-04-first-admin-at-startup`): the backend loads the catalogue and creates the first admin from `QUORMA_ADMIN_USERNAME`, `QUORMA_ADMIN_EMAIL` and `QUORMA_ADMIN_PASSWORD` at its first start, and `ENGINE_VERSION` is read from `pom.xml` with grep and sed. Python is for `make validate`, the demo database and the dumps. A forgotten admin password is reset by another admin (`PUT /admin/admins/{id}/password`). Keep it that way: a step needed to run the stack must not require Python.

Three ways to start the stack. The local one is this folder's `docker-compose.yml` (optional settings: `env.example`, copied to `.env`, which `.gitignore` keeps out); production and the demo live in `deploy/` at the repository root (shared with the web team, guide in `deploy/README.md`), whose entry files include this one:

| What | Command (from the repository root) | Database volume |
|---|---|---|
| Local and development | `docker compose up --build` in this folder | `quorma-backend-engine_quorma_postgres_data` |
| Production (one server, Caddy in front) | first start: `docker compose -f deploy/compose.yaml up -d --build` (the first admin from `deploy/.env`); every update after it: `bash deploy/redeploy.sh` (`deploy/README.md`, «Gestione») | `quorma_quorma_postgres_data` |
| Production on the demo database | `docker compose -f deploy/compose.demo.yaml up -d --build` | `quorma_quorma_demo_postgres_data`, loaded from `deploy/demo/*.sql` when new |
| Demo database on a PC | `docker compose -f deploy/compose.local-demo.yaml up -d --build` | the same demo volume |

`python tools/db/demo_seed.py` builds `deploy/demo/quorma-demo.sql` (git-ignored: password hashes) on the local demo stack, through the real API: it deletes the demo volume, starts the stack with `QUORMA_ADMIN_*` so the backend creates the demo admin, seeds it with `QUORMA_DEMO_PASSWORD` for the players, and dumps it. `quorma_db.py` takes `-f` paths relative to where it runs and reads the `.env` next to the first one (`deploy/.env` in production), then this folder's. All the stacks use the same container names, so only one runs at a time.

Maven is multi-module from the root `pom.xml` (`game-engine`, `engine-service`, `backend`).

## Workflow

1. Read the `AGENTS.md` of the folder you work in.
2. Check `docs/KNOWN-ISSUES.md` and `docs/OPEN-DECISIONS.md` (open balance and design questions) before touching related mechanics.
3. If the rules are ambiguous, **do not guess**: add an entry to `docs/KNOWN-ISSUES.md` and ask.
4. After a design change, add an entry to `docs/DECISIONS.md` (one row per topic, with the reason; not what the rulebook, a guide or the code already says) and a line to `docs/rules/CHANGELOG.md` when rules, data or engine behaviour changed, and run `make validate`. Balance passes are also told, step by step, in `balance-changelog/` at the git root.
5. Do not edit `docs/pdf/`.
6. Git tags always carry a prefix: `engine-…` and `ruleset-…` for versions (`docs/rules/VERSIONING.md`), `sal-…` for course milestones (the existing `v0.1.0-alpha-SAL` stays as it is).

## Do not invent canon

AI subfactions are *currents*, not planetary sovereigns. No AI card may be presented as a sovereign or as the Primaria. The rank ladder and its naming rules (`data/ranks.json`) were approved on 2026-12-07.

## Known gaps

See `docs/KNOWN-ISSUES.md`.
