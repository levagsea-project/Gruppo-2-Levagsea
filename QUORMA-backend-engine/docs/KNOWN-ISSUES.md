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

The English text is complete in this repository (2026-12-07, `2026-12-07-english-names`): every label of `data/labels/en.json`, the rulebook `docs/rules/rulebook-v1.0-beta.md`, and the names and flavour of the base set (`texts.en` of `data/sets/BASE.json`), all with the team glossary's names. The web app's own English (`Quorma/src/data/en.ts`) uses the glossary's names and no longer carries numbers in square brackets (checked 2026-12-08, after the web team's merge). Left:

- The `description` texts of `keyword.json`, `evolutions.json` and `synergies.json` duplicate the labels and can go, once the validator and the ruleset check stop reading them. Those three files are in the rule pack hash, so removing the texts changes the hash and needs a new engine version (`2026-12-08-engine-per-version`, `RulePackVersionTest`): do it together with the next engine version, never alone.
