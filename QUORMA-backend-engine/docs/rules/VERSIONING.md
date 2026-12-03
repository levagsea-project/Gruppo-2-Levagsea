# Ruleset versioning

- **Status:** approved by the team on 2026-11-29 (`2026-11-29-versioning-policy`); the version names are `2026-11-29-versioning-policy`.
- **Goal:** version 1.0 is the release. Until then anything may change, in rules and in code. After it, a released version never changes, and every stored match can be replayed on the engine image that played it.

## 1. What "a version" is

A version of the game is three things that must always travel together:

| Part | Where | Identified by |
|---|---|---|
| Rulebook | `docs/rules/regolamento-v<version>.md` | the ruleset version string |
| Rule pack | `data/*.json` (`vocab`, `keyword`, `evolutions`, `synergies`, `balance`, `invalid-combinations`, `subfactions`) | **rule pack hash**: SHA-256 of the canonical JSON of those files, in a fixed order (`RulesetLoader.HASHED_FILES` in `game-engine`) |
| Engine | `game-engine` code, built into the image `quorma-engine:<engine version>` | **engine version**: the Maven version of the root pom |

Every match records all three: `matches.ruleset_version`, `matches.ruleset_hash`, `matches.engine_version` in the backend, and the same fields in every MatchLog header.

The **ruleset version string** is for people (`1.0-alpha`, `1.0`, `1.1`). The **hash** is for machines: it proves which exact data a match used, even before 1.0 when the string does not change.

## 2. Development (now, until 1.0)

The version string stays **`1.0-alpha`**. It does not change with every edit.

- **Anything may change**, in the rulebook, `data/`, and the engine. There is no compatibility promise.
- **Every change is logged** in `docs/rules/CHANGELOG.md` under *Unreleased*, in the same pull request that makes it: date, area (`rules`, `data`, `engine`, `erratum`), what changed, and the `DECISIONS.md` or `KNOWN-ISSUES.md` ID if there is one.
- **Exact state** of any moment = git commit + rule pack hash. Development matches are disposable: when the rules change, old development replays may be refused or deleted.
- **Engine version: `1.0.0-alpha.N`.** N goes up by one in the pull request that changes what the engine does with the same input: a rule implemented differently, a new or changed MatchLog field. A change in `data/` alone does not bump it (the rule pack hash already changes). Reason: a replay is refused only when the engine version or the hash differs; an engine change under the same version and hash would replay to a different result (500 `replay.result_mismatch`) instead of a clean refusal (409). The backend shares the root pom version, so its jar carries the same number.
- **Balance labels `vX.Y.Z`** (`balance-changelog/` at the repository root) name balance passes for people, always next to the hash they produced. Machines use the hash. Card values (`data/sets/`) are not in the rule pack, so two labels can share a hash (v0.2.6 and v0.2.7). The labels stop at the release: a later balance pass is a ruleset version (section 4) and its notes are named after it.

## 3. Releasing a version

The same steps for 1.0 and for every later version:

1. The version is written in its three places: the rulebook file is renamed to `regolamento-v<version>.md` (its title and the «Stato» note say the version), `balance.json` → `ruleset_version`, and the root pom gets the engine version (section 6).
2. The *Unreleased* entries of `CHANGELOG.md` move under a heading with the version and the date.
3. The commit is tagged `ruleset-v<version>` and `engine-v<engine version>`.
4. The engine image is built from that tag (`make engine-image`, tagged `quorma-engine:<engine version>`) and pushed to the registry the backend pulls from.
5. The backend gets the new image as the one that starts real matches, and keeps every earlier released image for replays (section 5).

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
2. **The backend sends a replay to the image named by the match's `engine_version`**; a new real match goes to the current released image. To build before the first release after 1.0: today the backend knows one engine (`engine.service.url`) and refuses a replay recorded on another version (409 `replay.engine_version_mismatch`, `ReplayGuard`); it needs a map from engine version to service address, with one `engine-service` container per supported version.
3. **The engine still checks what it is given:** an input whose ruleset version or hash is not its own is refused, never played "close enough".
4. **Bug fixes after a release** go into the next version; the released image keeps its old behaviour. A bug that must be fixed in a released version anyway is a decision for `DECISIONS.md`, and the affected stored matches are marked as played on a faulty version, not rewritten.
5. **Card pools follow the version:** a pool snapshot is pinned to a ruleset version (`pool_snapshots.ruleset_version`), and a new ruleset version needs a new snapshot (what happens to existing decks: `2026-11-19-decks-migrate-at-login`).

## 6. Naming

| Item | During development | After 1.0 |
|---|---|---|
| Rulebook file | `docs/rules/regolamento-v1.0-alpha.md` | named after the version it describes: `regolamento-v1.0.md` at the release, renamed to the next development version (`regolamento-v1.1-alpha.md`) with the first change after it. Older texts are read from their tags. L'Arbitro takes the highest `regolamento-v*.md`, so a rename needs no change there; links to the file in the docs are updated in the same pull request |
| Rule pack | `data/*.json` | `data/*.json` is always the version in development; a released pack lives in its tag and its image |
| Changelog | `docs/rules/CHANGELOG.md`, *Unreleased* | one heading per released version |
| Balance notes | `balance-changelog/vX.Y.Z.md` (label and hash) | named after the ruleset version (`1.1`, ...) |
| Engine version | `1.0.0-alpha.N` (section 2) | semantic versioning, independent of the ruleset version: MAJOR for a change that breaks the MatchLog or the input contract, MINOR for a new ruleset version or feature, PATCH for fixes |
| Engine image | `quorma-engine:<engine version>` | the same, one per released version, kept while matches use it |
| Git tags | always with a prefix: `engine-v1.0.0-alpha.N` | `ruleset-vX.Y`, `engine-vX.Y.Z` |
