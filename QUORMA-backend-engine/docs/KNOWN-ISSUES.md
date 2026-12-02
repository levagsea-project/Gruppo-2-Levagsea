# Known issues and open points



Add an entry here instead of guessing. Remove it when fixed. Date format YYYY-MM-DD.

**ID format:** `YYYY-MM-DD-short-slug`, same as `DECISIONS.md` (no sequential numbers, to avoid collisions between branches). Old `KI-nn` IDs were converted on 2026-11-07.



## Fix before use


## Gaps

### `2026-11-29-data-notes-old-rule-numbers`: Three data notes still cite the rulebook's old section numbers

The rulebook rewrite of 2026-11-29 renumbered its sections. Every reference in code, tests, guides and the frontend was updated, except text inside the files of the rule pack hash, because any byte there changes `ruleset_hash` (the three golden logs, and stored replays would be refused): `data/balance.json` `hand_multipliers_permille._note` («regolamento 7.8», now 7.3.1), `data/subfactions.json` `_schema` and the IDENTITA cycle note («regolamento 2.4», now 3.4), `data/vocab.json` E64 description («regolamento 3.4.3», now 4.4.3; its copy in `docs/cards/card-effects.json` was left the same so the two stay identical). One more text must change with them: the `intrinsic_limit` of the ability Tacet's card uses (`data/balance.json`, inside the hash) and its copy, the `note` in `docs/cards/card-effects.json`, cite a tuning file of a local tool that is not in the repository (they must stay identical). Fix with the next data change that changes the hash anyway.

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

### `2026-11-17-base-set-engine-readings`: How the engine reads the base set where the data leaves room

The engine resolves the whole base set (`2026-11-17-base-set-engine`). Where the vocabulary or the card text left a choice, it does the following. All of them are decided (`2026-12-02-engine-readings`); the ones below are still to apply as decided, and each line says the decision.

Until the next change of the rule pack hash, two data texts still describe the old readings, while the engine and the rulebook follow the new ones: `data/vocab.json` T19 («tramite danno da combattimento o effetto»: now only a combat kill of an enemy, ruleset 9.9) and E61/E59 (Confine and Conformità strip DEF bonuses and may destroy, ruleset 4.2.6). They change with the data pass, together with `2026-11-29-data-notes-old-rule-numbers`.

- **Order after blows**: destructions (T10, T19, T36, T37) resolve first, then damage (T13, T38, T11), then survivors (T12), each a separate stack. Decided: one stack in ruleset 12.3 order, two abilities of one card in written order.
- **T6/T7** ("quando attacca", "quando e' attaccata") fire before the blow; in Cycle 1 all of them resolve before the simultaneous blows are worked out. T22 and T39 replacements come first. Decided: confirmed, the whole of Cycle 1 is simultaneous; to write in the rulebook.
- **E35** (La risposta prima della lettera) draws the top card: a creature goes to the lowest empty lane (with none it stays on the deck), a spell resolves, an equipment waits for the next creature. Decided: the creature goes to the bottom of the deck (a parameter, `bottom` only for now).
- **E47** (Assegnazione sospesa) keeps every empty lane of the affected player empty for one Refill pass, then it is spent; the deck is not touched. Decided: from when it resolves to the next End of turn it blocks every placement in the affected player's empty lanes.
- **Spells' static effects**: aimed at a selection (S33-S40) they go to the creature chosen when the spell resolves; aimed at a group (S9, S10, S11, S20) they reach whoever is in it at each moment. A T4 selection (Voce fuori conteggio, Chi conta) is chosen at each Evaluate. Decided: groups and T4 selections are fixed when the spell resolves.
- **E30 and E32 with C9**: the condition is read on the hand that results; the substitution is used only if it gives the best hand (it is optional). Decided: confirmed; to cover with a test.
- **Card params**: a card may write any number of its ability's balance entry (for example `max_stacks` of Assimilazione), as `$tune` already read them from the card first. Decided: only the parameters declared per card may be written on a card.
- **K_CONTA_COME** is `open` on every rank: `limited` with every rank is refused by the validator; the set uses it on ranks 5, 7, 10 and K. Decided: stays `open`, on purpose; to write in `data/AGENTS.md`.


### `2026-11-19-starter-deck-not-validated`: The starter decks are a first rule, not a validated design

Every new player gets one starter deck per faction, chosen by a fixed rule in `StarterDeckService`: the lowest creatures first (rank 2 upwards, the Ace last, one per suit and rank) up to the fewest creatures the faction's deck rules allow (20 for Resistenza Umana, 24 for Potenze Artificiali), then spells and equipment alternately by card code up to 32 cards. `DeckValidator` accepts them, so they are legal, but nothing more has been checked: they have not been simulated or playtested, so it is not known whether they win or lose against each other, against a deck built from packs, or against the defense decks of other players. The choice ignores the suits' synergies (a deck of four suits at ranks 2 to 6 reaches few of them), abilities and the subfaction matrix, and the support cards are the first ones by code, not the best ones. Every player gets the same decks. To decide: whether the starter decks are authored by the design team (a list in the set file, which also lets them be tested like any build, with the five-build matrix of `data/AGENTS.md` section 9) instead of derived by a rule, and what strength a new player's first deck should have. Until then the rule only guarantees a legal, playable deck so that a new player can play at once.

Balance v0.2 (`balance-changelog/RIEPILOGO.md`, section 8) did not change how starter decks are built: the rule above is still the one in `StarterDeckService`, and the cards it picks are the same, although four of them got new values (Pannello `BASE-RES-2-VES-SPE`, `BASE-RES-4-FRA-SPE`, `BASE-AI-3-FRA-MER`, `BASE-AI-6-SPI-EFF`). Ines is an Ace, so the rule leaves her out. The rule's own decks were still not measured. The study simulated a **different** generator, not implemented: 1 Ace, 3 or 4 face cards, Tier 2 and Tier 1 creatures in a 1:2 ratio, support cards at a random 35-65%, one suit at most 35-40%, regenerated up to 4 times. In 20,000 matches it won 50.5% against itself (only 13% of its decks needed regenerating), but only 32% against a deck built around one suit and 42% against one built around combinations. Giving a new player an Ace and 3 or 4 face cards also takes value from the packs, so it was left out. Other ideas proposed and not implemented: the starter as a choice between archetypes, deliberate holes in the deck, a pack slot that follows the holes of the player's deck, several versions of the same card. These numbers say what a generated deck is worth, not what the current rule's deck is worth.

### `2026-11-19-admin-card-tools`: There is an admin API for the catalogue, and no admin tool

`/admin/catalogue` can do everything (a draft, its preview and publish, batch import and export, drift, direct edits of texts, set status and membership, and pack types), but there is no screen for it. Next step: an admin card editor (a card, its texts in every language, its sets, with the engine's preview) and admin set tools (create a set, change its status and dates, move cards in and out, edit its pack types). The problem codes of a draft report (`draft.*`, and the engine's `card.*`, `pool.*`, `pack.*`) are data for the tool to translate and have no labels yet, and a pack type's name is not data yet. The tool also needs a switch for `onSale` of a pack type (`PUT /admin/catalogue/pack-types/{code}`, `2026-12-01-packs-and-support-cards`), and a shop page that stays open keeps listing a type closed after it loaded until it is reloaded (the purchase is refused with `pack.not_on_sale`, nothing is lost: the web team may reload the list on that error). Only one draft can be open at a time, so two admins cannot work in parallel.

