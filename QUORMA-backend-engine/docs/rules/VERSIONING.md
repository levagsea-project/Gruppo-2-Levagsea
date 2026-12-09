# Ruleset versioning

- **Status:** approved by the team on 2026-11-29 (`2026-11-29-versioning-policy`); the version names are `2026-11-29-versioning-policy`.
- **Goal:** version 1.0 is the release. Until then anything may change, in rules and in code. After it, a released version never changes, and every stored match can be replayed on the engine image that played it.

## 1. What "a version" is

A version of the game is three things that must always travel together:

| Part | Where | Identified by |
|---|---|---|
| Rulebook | `docs/rules/regolamento-v<version>.md` | the ruleset version string |
| Rule pack | `data/*.json` (`vocab`, `keyword`, `evolutions`, `synergies`, `balance`, `invalid-combinations`, `subfactions`) | **rule pack hash**: SHA-256 of the canonical JSON of those files, in a fixed order (`RulesetLoader.HASHED_FILES` in `game-engine`) |
| Engine | `game-engine` code, built into the image `ghcr.io/levagsea-project/quorma-engine:<engine version>` | **engine version**: the Maven version of the root pom |

Every match records all three: `matches.ruleset_version`, `matches.ruleset_hash`, `matches.engine_version` in the backend, and the same fields in every MatchLog header.

The **ruleset version string** is for people (`1.0-alpha`, `1.0-beta`, `1.0`, `1.1`). The **hash** is for machines: it proves which exact data a match used, even before 1.0 when the string does not change.

## 2. Development (now, until 1.0): alpha, then beta

Before 1.0 the version string names the stage, not each edit: **`1.0-alpha`** while the game was being built, **`1.0-beta`** since 2026-12-05 (`2026-12-05-beta`). It does not change with every edit.

- **Beta** means the game is complete and playable, and it is what the presentation and the hand-off run on. The rules below still apply: nothing is promised, and anything may still change. The engine is `1.0.0-beta.2` since 2026-12-09 (the same behaviour as `1.0.0-beta.1`, a new rule pack: `2026-12-09-balance-questions-out-of-the-rule-pack`); the next change makes it `1.0.0-beta.3` by the engine rule below. The backend and the frontend may change freely: a match records only the ruleset version, the rule pack hash and the engine version, so they are not part of a version. A balance change in `data/` changes the hash, not the version string, and it bumps the engine version (engine rule below).
- **Moving to the next stage** (alpha to beta, or beta to the release, section 3): rename the rulebook and its translation, write the version in `balance.json` → `ruleset_version` and in the root pom, and add a heading to `CHANGELOG.md`. The golden files then change only in `engine_version`, `ruleset_version`, `ruleset_hash` and `result_hash`. Pool snapshots are pinned to the ruleset version, and the backend sends a snapshot's version to the engine, so a database made before the move cannot play matches: recreate it (development) or publish new snapshots.
- **Translations of the rulebook:** `docs/rules/rulebook-v<version>.md` is the English text of `regolamento-v<version>.md`, with the same numbering, the same bracketed numbers and the two block openings in English (`> **In short:**`, `> **Example.**`). The backend serves it for `Accept-Language: en` only when its version is the Italian one's; otherwise English falls back to Italian. The Italian text is the one that applies. A change to the Italian rulebook is made to the English one in the same pull request: `RulesetTest` fails when the two differ in numbering, and `RulesetConsistencyTest` checks the numbers of both against `data/`.

- **Anything may change**, in the rulebook, `data/`, and the engine. There is no compatibility promise.
- **Every change is logged** in `docs/rules/CHANGELOG.md` under *Unreleased*, in the same pull request that makes it: date, area (`rules`, `data`, `engine`, `erratum`), what changed, and the `DECISIONS.md` or `KNOWN-ISSUES.md` ID if there is one.
- **Exact state** of any moment = git commit + rule pack hash. Development matches are disposable: when the rules change, old development replays may be refused or deleted.
- **Engine version: `1.0.0-alpha.N`, then `1.0.0-beta.N`.** N goes up by one in the pull request that changes what the engine does with the same input: a rule implemented differently, a new or changed MatchLog field, and, since `1.0.0-beta.1`, any change to the rule pack (the `data/*.json` files of the hash; `2026-12-08-engine-per-version`). Replays are routed by engine version only (section 5), so one engine version plays exactly one rule pack: `RulePackVersionTest` (`game-engine`) fails when the hash changes and the version does not, and `game-engine/src/test/resources/rule-packs-by-engine-version.json` records one line per version, only ever added. Before beta a change in `data/` alone did not bump it. Reason for the bump on engine changes: a replay is refused only when the engine version or the hash differs; an engine change under the same version and hash would replay to a different result (500 `replay.result_mismatch`) instead of a clean refusal (409). The backend shares the root pom version, so its jar carries the same number.
- **Balance labels `vX.Y.Z`** (`balance-changelog/` at the repository root) name balance passes for people, always next to the hash they produced. Machines use the hash. Card values (`data/sets/`) are not in the rule pack, so two labels can share a hash (v0.2.6 and v0.2.7). The labels stop at the release: a later balance pass is a ruleset version (section 4) and its notes are named after it.

## 3. Releasing a version

The same steps for 1.0 and for every later version:

1. The version is written in its three places: the rulebook file is renamed to `regolamento-v<version>.md` (its title and the «Stato» note say the version) and its translation to `rulebook-v<version>.md`, `balance.json` → `ruleset_version`, and the root pom gets the engine version (section 6).
2. The *Unreleased* entries of `CHANGELOG.md` move under a heading with the version and the date.
3. The commit is tagged `ruleset-v<version>` and `engine-v<engine version>`.
4. Pushing the `engine-v<engine version>` tag publishes the engine image (`.github/workflows/engine-image.yml`: `ghcr.io/levagsea-project/quorma-engine:<engine version>`, the name a local build gets too, amd64 and arm64, refused if that version is already published). Locally, `make engine-image` builds the same image under the same name.
5. The new engine starts real matches; the version it replaces stays replayable by starting its engine (`deploy/engine.sh up <version>`, section 5), nothing else to configure.

## 4. After a release

**A released version is immutable:** its git tags and its engine image never change. An image is never deleted while stored matches name its engine version.

**Any change that can alter the result of some match is a new version.** Never edit a released version to fix it.

| Change | New version | Example |
|---|---|---|
| Only numbers in `balance.json` (placeholders, rebalance) | minor: 1.0 → 1.1 | Pair multiplier 1100 → 1150 |
| A rule, the turn structure, hand ranking, vocabulary or a new effect or keyword | major: 1.x → 2.0 | A new hand type, a new phase |
| Wording only, no outcome changes (typo, clearer sentence) | none: an **erratum** line in `CHANGELOG.md` | "7.2: clarified that the Ace is high" |

If you are not sure whether a change alters an outcome, it does: if any golden file changes, the change needs a new version.

## 5. Replays: one engine image per version

1. **Each released version keeps its own engine image**, built from its tag. The code that played a match is the code that replays it, so the engine needs no version checks inside, and the tests run on the current code only.
2. **The backend sends a replay to the engine of the match's `engine_version`, and a new match only to the current engine** (`EngineRouter`, `2026-12-08-engine-per-version`). The current engine is `engine.service.url`. The engine of any other version is reached by name, `http://engine-<version with dashes>:8081` (`engine.replay-url`; `engine.replay-services` lists exceptions), the container `deploy/engine.sh up <version>` starts from its published image. Nothing is configured per version and the backend is never restarted for it: an old version is brought up for a grace period after an update or for an event, and brought down again, with that script alone. What a player gets:

   | Situation | Answer |
   |---|---|
   | New match, current engine up | played on the current engine, never on an older one |
   | New match, current engine down | 503 `engine.unavailable`, nothing is stored or charged |
   | Replay of the current version, its engine down | 503 `engine.unavailable` (wait and retry) |
   | Replay of another version whose engine is up | replayed there and checked against the stored hash |
   | Replay of another version whose engine is not running | 409 `replay.engine_version_mismatch` (not active now: retrying does not help), also while the current engine is down |
   | The engine that answers is another version, or another rule pack | 409 `replay.engine_version_mismatch` or `replay.ruleset_mismatch` |

   The backend asks the current engine its version before every replay, and remembers the last answer for when it is down; if the current engine has not answered since the backend started, every replay gets the honest 503.
3. **The engine still checks what it is given:** an input whose ruleset version or hash is not its own is refused, never played "close enough".
4. **Bug fixes after a release** go into the next version; the released image keeps its old behaviour. A bug that must be fixed in a released version anyway is a decision for `DECISIONS.md`, and the affected stored matches are marked as played on a faulty version, not rewritten.
5. **Card pools follow the version:** a pool snapshot is pinned to a ruleset version (`pool_snapshots.ruleset_version`), and a new ruleset version needs a new snapshot (what happens to existing decks: `2026-11-19-decks-migrate-at-login`).

## 6. Naming

| Item | During development | After 1.0 |
|---|---|---|
| Rulebook file | `docs/rules/regolamento-v1.0-beta.md`, its English translation `rulebook-v1.0-beta.md` | named after the version it describes: `regolamento-v1.0.md` at the release, renamed to the next development version (`regolamento-v1.1-alpha.md`) with the first change after it. Older texts are read from their tags. L'Arbitro takes the highest `regolamento-v*.md`, so a rename needs no change there; links to the file in the docs are updated in the same pull request |
| Rule pack | `data/*.json` | `data/*.json` is always the version in development; a released pack lives in its tag and its image |
| Changelog | `docs/rules/CHANGELOG.md`, *Unreleased* | one heading per released version |
| Balance notes | `balance-changelog/vX.Y.Z.md` (label and hash) | named after the ruleset version (`1.1`, ...) |
| Engine version | `1.0.0-alpha.N`, then `1.0.0-beta.N` (section 2) | semantic versioning, independent of the ruleset version: MAJOR for a change that breaks the MatchLog or the input contract, MINOR for a new ruleset version or feature, PATCH for fixes |
| Engine image | `ghcr.io/levagsea-project/quorma-engine:<engine version>`, the same name built locally or pulled | the same, one per released version, kept while matches use it |
| Git tags | always with a prefix: `engine-v1.0.0-beta.N`, and `ruleset-v1.0-beta` on the commit the presentation runs on | `ruleset-vX.Y`, `engine-vX.Y.Z` |
