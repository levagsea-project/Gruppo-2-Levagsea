# Known issues and open points



Add an entry here instead of guessing. Remove it when fixed. Date format YYYY-MM-DD.

**ID format:** `YYYY-MM-DD-short-slug`, same as `DECISIONS.md` (no sequential numbers, to avoid collisions between branches). Old `KI-nn` IDs were converted on 2026-11-07.



## Fix before use


## Gaps

### `2026-11-28-lorekeeper-presets-untested`: Most provider presets of the lorekeeper page are untested

The assistants' chat (`assistants/web/`, also inside the site's rules page) calls the player's provider straight from the browser. Tested with a real request from a browser: **Ollama** and **Gemini** (2026-11-28). Still to test with a key (a question and "Prova connessione" in the page; then set `access` in `assistants/web/src/providers.ts` to `works` or `broken`):

- **Claude, OpenRouter, DeepSeek, OpenAI, Groq, Mistral**: only the CORS preflight was checked (curl, 2026-11-27); a real request may still fail (CORS on the response, refused tool schemas, browser header rules).
- **LM Studio** and **Personalizzato (compatibile OpenAI)**: nothing checked.

Until then the panel shows those presets as not verified. OpenRouter is the fallback for a provider that refuses browser calls.

### `2026-11-29-game-text-english`: English game text, what is left

The English text is complete in this repository (2026-12-07, `2026-12-07-english-names`): every label of `data/labels/en.json`, the rulebook `docs/rules/rulebook-v1.0-beta.md`, and the names and flavour of the base set (`texts.en` of `data/sets/BASE.json`), all with the team glossary's names. Left:

- **A database that already exists has no English card texts**: they reach it by importing `data/sets/BASE.json` with `POST /admin/catalogue/import` in mode `add-only` (it fills missing texts and touches no card), or by a new database. The labels and the rulebook need only the new backend image.
- **The web app's own English** (`Quorma/src/data/en.ts`, the web team's): its static pages still say Resistenza Umana, Potenze Artificiali, «The Adattati» and the Italian suits, and its suit synergy texts still carry old numbers in square brackets (+[300] ATK, [700] DEF), which the rulebook no longer has. The glossary's names and the numbers of `GET /glossary` are what it should show.
- The `description` texts of `keyword.json`, `evolutions.json` and `synergies.json` duplicate the labels and can go, once the validator and the ruleset check stop reading them.
