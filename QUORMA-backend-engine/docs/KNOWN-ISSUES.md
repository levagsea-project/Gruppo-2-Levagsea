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

### `2026-11-29-game-text-english`: The game text is served in Italian only, and the web app still builds its own

`GET /labels/en` is Italian wherever English has no key: `game.keyword.*`, `game.evolution.*`, `game.ability.*`, `game.synergy.*` and `game.resolution_class.*` exist in `it.json` only (`validate.py` lets English lack them), and `GET /ruleset` is Italian only. To translate: the keyword, Evolution, synergy and class texts, then the `game.ability.*` pieces (about 140 keys; the `.one` and `.many` forms are Italian's two verb forms, another language may need other forms or another word order, which lives in the templates `clause`, `join`, `when.*` and `group*`), then the ruleset (a separate decision). The data files still carry `description` texts (`keyword.json`, `evolutions.json`, `synergies.json`): the validator and the ruleset check read them, and they duplicate the labels; they can go once nothing reads them.

The web app (`Quorma/`, not ours to edit) still composes ability text itself (`src/lib/abilities.ts`, `abilityEffects.ts`) and imports `keyword.json`, `evolutions.json`, `balance.json` and `labels/it.json` at build time. It must switch to `GET /labels/{locale}`, `GET /glossary`, `GET /cards`, the resolved `abilities` of the card responses (a breaking change) and `GET /ruleset`: every change is in the OpenAPI document and in the integration document for the web and mobile teams, with what to do for each. Until it switches (decided with the user on 2026-11-29: the backend merges first), Quorma shows no written abilities and shows the keywords' default values instead of the card's own, because `abilities` is no longer the raw JSON it expects.

### `2026-12-01-web-stores-new-token`: The web app must keep the token that `PUT /me/password` returns

A password change now ends every session opened before it (`2026-12-01-password-change-ends-sessions`), the caller's included, so `PUT /me/password` answers 200 with the body of login (`token`, `expiresInSeconds`, `userId`, `username`, `role`) instead of 204. **Frontend change needed** (`Quorma/`, not ours to edit): the settings screen must call it and store the answer with `saveSession` (keeping the "remember me" choice of the session), otherwise the player is sent to the login at the next call. Checked on the merged `WMD` (2026-12-01): `authedRequest` in `src/lib/auth.ts` already clears the session and goes to `/accedi` on a 401, so other devices and old tabs handle the end of a session; but the Password row of `src/components/profile/SettingsTab.tsx` is still a disabled button and nothing calls `PUT /me/password` or `PUT /me/email`, so there is no code to change yet, only to write. A wrong current password is 403 `auth.current_password_wrong`, which `authedRequest` does not treat as a logout.

Still not done: the new email is not verified (no mail service), and password recovery by email does not exist. A service token for the assistants, if one is built, will carry no version, so a password change will not revoke it; its short life bounds that.

### `2026-11-19-admin-card-tools`: The admin tool covers the catalogue only, and one admin at a time

`/admin/catalogue` can do everything (a draft, its preview and publish, batch import and export, drift, direct edits of texts, set status and membership, and pack types, with their names by language). The web team's backoffice (`/backoffice` in `Quorma/`) covers the catalogue and the simulation; the problem codes of a draft report have labels, and a pack type's name is data (`pack_type_texts`). Still missing in that tool: the `onSale` switch of a pack type and the names of pack types, and screens for the rest of `/admin` (accounts, credits, audit, statistics, news, contact), which the web team may leave out for lack of time. A shop page that stays open keeps listing a type closed after it loaded until it is reloaded (the purchase is refused with `pack.not_on_sale`, nothing is lost: the web team may reload the list on that error). Only one draft can be open at a time, so two admins cannot work in parallel.


### `2026-12-03-web-ranked`: The web app has no ranked mode yet

**Frontend change needed** (`Quorma/`, not ours to edit): a ranked entry that calls `POST /ranked` (request and response of `/matchmaking`), shows the rating from `GET /ranked/me` and the `ratingChange` of a series (present only when `kind` is `RANKED`, also in the history and in the unread results of the defender). A series `kind` can now be `RANKED`: code that treats every kind other than `CHALLENGE` as matchmaking must be checked. No new error codes.

Not done: leaderboard, rating in the public profile, seasons.

### `2026-12-03-ranked-schema`: Recreate local databases for ranked

`V1` (`users.rating`) and `V6` (`RANKED` kind, `match_series.rating_change_a`/`_b`) were edited in place (`2026-11-06-flyway-migrations`): a database created before fails the Flyway checksum and must be recreated: with Docker Compose, `docker compose down`, then `docker volume rm <project>_quorma_postgres_data` (**deletes all local data**; the exact name is in `docker volume ls`), then `make up` (without make: `ENGINE_VERSION=<pom version> docker compose up --build`).
