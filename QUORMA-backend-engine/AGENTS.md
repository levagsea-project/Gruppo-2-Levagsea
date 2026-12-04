# QUORMA: agent guide (root)

Digital, deterministic collectible card game. Two factions (Resistenza Umana, Potenze Artificiali), eight subfactions, four suits. Players make **no decisions during a match**: same decks + same seed = same match (Regola d'Oro 0).

This repo covers the Software team's perimeter (data, engine, backend, and the `assistants/` side project) plus the project docs. The frontend belongs to the Web team and talks to the backend only through the Swagger/OpenAPI contract.

## Repo map

| Folder | What | Read first |
|---|---|---|
| `data/` | The card-effect system: vocabulary, keywords, evolutions, suit synergies, balance numbers, rank ladder, validator | `data/AGENTS.md` |
| `game-engine/` | Pure Java 25 deterministic simulation core. **No Spring** (enforced in its pom). Tested with plain JUnit | `game-engine/AGENTS.md` |
| `engine-service/` | Spring Boot 4.1.x HTTP wrapper around `game-engine`, runs in a Docker container (port 8081) | `engine-service/AGENTS.md` |
| `backend/` | Spring Boot API, PostgreSQL, economy, decks, trades, replays, telemetry | `backend/AGENTS.md` |
| `assistants/` | A separate, removable Python service (package `lorekeeper`): an archivist over the lore vault and l'Arbitro over the rules and the game text, plus a bring-your-own-key chat page in `web/`. Builds its rules pack from the backend's public endpoints; no other module depends on it | `assistants/AGENTS.md` |
| `docs/` | Ruleset, lore, architecture proposal, decisions, known issues | `docs/AGENTS.md` |

Working in a subfolder? Its `AGENTS.md` adds to this file. `CLAUDE.md` files only import the matching `AGENTS.md` (`@AGENTS.md`) so Claude Code and other agents read the same text.

## Source of truth

1. **Rules and numbers:** `docs/rules/` (ruleset v1.0-alpha) for turn structure, hands, combat and suit synergies. `data/` is the machine-readable implementation of the abilities and synergies. The two must agree. If they differ, log it in `docs/KNOWN-ISSUES.md` and ask; never silently change either one.
2. **Names and lore:** `docs/lore/`. `data/ranks.json` is a lore *proposal* until the narrative team approves it.
3. **Architecture:** `docs/architecture/` is a proposal. Decisions taken since are in `docs/DECISIONS.md`.
4. Every number in square brackets or marked placeholder is a playtest value, not a final one.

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

Game text, card names, lore and faction names are **Italian**, spelled exactly as in the ruleset (SEKTAC, MEROZYN, EFFRIX, YLMOR, Adattati, Spezzasigilli, Portanome, Segnaterra). Code, identifiers, JSON keys and agent guides are **English**. Commit messages are **Italian**.

## Commands

```
make validate     # validates all data files; must show 0 errors before any commit touching data/
make engine-test  # game-engine unit tests (needs Maven + JDK 25)
make test         # every test of every module (the backend integration tests need Docker running)
make engine-image # builds the engine image tagged with the engine version (the pom version); the build refuses a wrong tag
make up           # docker compose up --build, with the engine image tagged with the engine version
docker compose up --build   # postgres + engine-service + backend + lorekeeper (chat page on 127.0.0.1:8090)
docker compose --profile embeddings up --build   # the same, with an Ollama sidecar for the lorekeeper's embeddings (pulls bge-m3, about 1.2 GB, once)
python tools/db/quorma_db.py init [--reset]      # a clean database ready for production: migrations, catalogue, first admin (make db-init)
python tools/db/quorma_db.py admin               # create the first admin; --reset-password for a new password (make db-admin)
python tools/db/quorma_db.py dump                # plain SQL dump into db-export/ (git-ignored); restore FILE --yes loads one (make db-dump, db-restore)
```

The database commands run on Windows and Linux (Python 3.9+, `python3` on Linux), need only Python and Docker with the compose plugin, and reach PostgreSQL through `docker compose exec` (no published port, no local psql). Add `-f <override>` for another compose file; `init --no-build` uses images pulled from a registry instead of building them. The database user and name are `--db-user`/`--db-name`, else `POSTGRES_USER`/`POSTGRES_DB` from the environment or the repo's `.env`, else `quorma`. **External PostgreSQL** (RDS, another machine): set `QUORMA_DATABASE_URL` (`postgresql://user@host:5432/db?sslmode=require`; the password in the URL, or in `PGPASSWORD`) and the same commands run psql and pg_dump in a throwaway `postgres:16` container (`QUORMA_PG_IMAGE`: major version at least the server's), start only the engine and the backend (`--no-deps`), and `init --reset` empties the schema `public` instead of deleting a volume. The backend's `SPRING_DATASOURCE_URL` must point at the same server. A server on the host itself is `host.docker.internal` from that container. Admin credentials: `--username`/`--email` or `QUORMA_ADMIN_USERNAME`, `QUORMA_ADMIN_EMAIL`, `QUORMA_ADMIN_PASSWORD`; without the password variable it is asked at the terminal, never taken as an argument.

Three ways to start the stack. The local one is this folder's `docker-compose.yml`; production and the demo live in `deploy/` at the repository root (shared with the web team, guide in `deploy/README.md`), whose entry files include this one:

| What | Command (from the repository root) | Database volume |
|---|---|---|
| Local and development | `docker compose up --build` in this folder | `quorma-backend-engine_quorma_postgres_data` |
| Production (one server, Caddy in front) | `docker compose -f deploy/compose.yaml up -d --build`, then once `python3 QUORMA-backend-engine/tools/db/quorma_db.py -f deploy/compose.yaml init` | `quorma_quorma_postgres_data` |
| Production on the demo database | `docker compose -f deploy/compose.demo.yaml up -d --build` | `quorma_quorma_demo_postgres_data`, loaded from `deploy/demo/*.sql` when new |
| Demo database on a PC | `docker compose -f deploy/compose.local-demo.yaml up -d --build` | the same demo volume |

`python tools/db/demo_seed.py` builds `deploy/demo/quorma-demo.sql` (git-ignored: password hashes) on the local demo stack, through the real API, with the passwords from `QUORMA_ADMIN_PASSWORD` and `QUORMA_DEMO_PASSWORD`. `quorma_db.py` takes `-f` paths relative to where it runs and reads the `.env` next to the first one (`deploy/.env` in production), then this folder's. All the stacks use the same container names, so only one runs at a time.

Maven is multi-module from the root `pom.xml` (`game-engine`, `engine-service`, `backend`).

## Workflow

1. Read the `AGENTS.md` of the folder you work in.
2. Check `docs/KNOWN-ISSUES.md` and `data/balance.json` → `open_decisions` before touching related mechanics.
3. If the rules are ambiguous, **do not guess**: add an entry to `docs/KNOWN-ISSUES.md` and ask.
4. After a design change, add an entry to `docs/DECISIONS.md` (one row per topic, with the reason; not what the rulebook, a guide or the code already says) and a line to `docs/rules/CHANGELOG.md` when rules, data or engine behaviour changed, and run `make validate`. Balance passes are also told, step by step, in `balance-changelog/` at the git root.
5. Do not edit `docs/pdf/`.
6. Git tags always carry a prefix: `engine-…` and `ruleset-…` for versions (`docs/rules/VERSIONING.md`), `sal-…` for course milestones (the existing `v0.1.0-alpha-SAL` stays as it is).

## Do not invent canon

AI subfactions are *currents*, not planetary sovereigns. No AI card may be presented as a sovereign or as the Primaria. Proper names for J/Q/K/Ace cards are not approved yet (`data/ranks.json` → `status`).

## Known gaps

See `docs/KNOWN-ISSUES.md`.
