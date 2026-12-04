# Known issues and open points



Add an entry here instead of guessing. Remove it when fixed. Date format YYYY-MM-DD.

**ID format:** `YYYY-MM-DD-short-slug`, same as `DECISIONS.md` (no sequential numbers, to avoid collisions between branches). Old `KI-nn` IDs were converted on 2026-11-07.



## Fix before use


## Gaps

### `2026-11-28-lorekeeper-presets-untested`: Most provider presets of the lorekeeper page are untested

The lorekeeper chat page (`assistants/web/`, side project) calls the player's provider straight from the browser. Tested with a real request from a browser: **Ollama** and **Gemini** (2026-11-28). Still to test with a key (a question and "Prova connessione" in the page; then set `access` in `assistants/web/src/providers.ts` to `works` or `broken`):

- **Claude, OpenRouter, DeepSeek, OpenAI, Groq, Mistral**: only the CORS preflight was checked (curl, 2026-11-27); a real request may still fail (CORS on the response, refused tool schemas, browser header rules).
- **LM Studio** and **Personalizzato (compatibile OpenAI)**: nothing checked.

Until then the panel shows those presets as not verified. OpenRouter is the fallback for a provider that refuses browser calls.

### `2026-11-29-game-text-english`: The game text is served in Italian only

**To be done last** (user, 2026-12-04): after everything else for the presentation. Italian is the fallback for whatever English lacks, so the frontend needs no change: the same APIs and label files simply start answering in English.

- **Labels:** `en.json` has 42 of the 364 `game.*` keys of `it.json` (2026-12-04); `game.ability.*`, `game.keyword.*`, `game.evolution.*`, `game.synergy.*` and `game.resolution_class.*` are missing (`validate.py` lets English be partial, so it can go in chunks). The `game.ability.*` pieces need care: the `.one` and `.many` forms are Italian's two verb forms, and another language may need other forms or another word order, which lives in the templates `clause`, `join`, `when.*` and `group*`.
- **Rulebook:** `GET /ruleset` parses the Italian file and always answers `locale: it`. Needed: an English Markdown next to `docs/rules/regolamento-v1.0-alpha.md`, bundled into the jar, picked by `Accept-Language`, and a decision on `RulesetConsistencyTest`, which finds passages by their Italian content (check only the Italian file, or add English patterns so the English text cannot drift from `data/`).
- **Card names and flavour:** `data/sets/BASE.json` has only `texts.it` (plus the English pack type names); it needs `texts.en`, written with `tools/base-set/export_card_texts.py` or by hand, then imported (add-only fills the missing texts) or loaded into a new database.

Afterwards the `description` texts of `keyword.json`, `evolutions.json` and `synergies.json` can go: the validator and the ruleset check still read them, and they duplicate the labels. The web app (`Quorma/`) shows the players' cards from the backend's `CardAbility` and imports `data/labels/*.json` at build time, so the English labels reach it with its next build.
