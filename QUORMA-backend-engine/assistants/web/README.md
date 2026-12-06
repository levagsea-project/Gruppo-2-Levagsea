# assistants/web: the BYOK chat page

The archivist's chat page. A player talks to the archivist with **their own model**: the browser calls the provider directly with the player's key, and the lore comes from the lorekeeper's JSON API. Part of the lorekeeper side project: **not approved, standalone, removable** (delete `assistants/`).

**Standalone on purpose.** It does not use or change the QUORMA frontend (Web team). The look is its own, good enough for a demo; before a real release it takes the site's style, or the Web team moves it into the site. The login comes later (see below).

## What it does

- **Two tabs**, Archivio (`/`) and Regole (`/regole`, l'Arbitro), each with its own assistant-ui thread; settings and key shared. The Regole tab opens when `/health` reports a loaded rules pack, and says which ruleset and data it answers from (under the title and in the footer).
- **Providers** through the AI SDK, one preset each, with "Prova connessione" and "Carica modelli". Tested from a browser with a key: Ollama and Gemini (2026-11-28). The other presets: `docs/KNOWN-ISSUES.md`, `2026-11-28-lorekeeper-presets-untested`.
- **The prefetch loop**: the page searches before the model writes, retries a bare follow-up with `about`, shows a refusal or a silence directly (with the hand-off button to the other tab), fetches the depth on «raccontami tutto», keeps a window of exchanges and `explored`, takes the tools from `GET /api/tools`, runs the last model step without tools, and lists the "Fonti" under each answer.
- **Models without tools** ("Usa gli strumenti" off: the records go into the system text, one model call, no tools) and **"Nessun modello"** (the records shown as they are, depth on request).
- **L'Arbitro's extras** (`DomainConfig.numberCheck`, `rulesetLinks`): the **number check** (`src/numbers.ts`) marks an answer «Numeri da verificare» when it has a number that no result of the turn and not the question contains (thousands separators and decimal commas normalised, integers up to 10 not checked), and «Contiene un calcolo» when it works out a sum; **«§7.8»** in an answer or a source links to the **ruleset view** `/regole/testo#r-7.8` (`src/ruleLinks.ts`, a remark plugin on text nodes only), opened in a new browser tab so the chat stays. The view (`src/components/RulesetView.tsx`) reads `GET /api/rules/ruleset` (the pack's rules) and renders them with its own small renderer (`RuleText.tsx`: paragraphs, lists, tables; no Markdown library, no HTML).
- **Served by the lorekeeper**: `docker compose up --build lorekeeper` (from the repo root) serves page, API and MCP on `127.0.0.1:8090`.

## Run

```
cd assistants && python -m lorekeeper          # the API on 127.0.0.1:8090
cd assistants/web && npm install && npm run dev   # the page on http://localhost:5173, /api proxied to :8090
npm test           # Vitest
LK_LIVE=1 npx vitest run src/models.test.ts   # also a real request to the local Ollama (LK_MODEL)
LK_LIVE=1 npx vitest run src/live.test.ts     # client_check's conversations through the page loop (lorekeeper on :8090; LK_MODE=text, LK_URL)
npm run build      # dist/, then the lorekeeper serves it at http://127.0.0.1:8090/
```

`docker compose up --build lorekeeper` (from the repo root) builds the page in a Node stage and serves it from the same container. Without a build (`web/dist` missing) the server runs as before and `/` is a 404.

## Layout

| File | Role |
|---|---|
| `src/domains.ts` | Everything that differs between the archivist and l'Arbitro (API base, tools, labels, hand-off). The loop and the UI take a `DomainConfig` |
| `src/api.ts` | **Every** call to the lorekeeper. The login hooks in here (`setAuthProvider`) |
| `src/base.ts` | Where the page is served (`/` or `/assistant/`, from the `<base href>` the server adds): every own URL goes through `at()` |
| `src/session.ts` | The site's session turned into a service token; the game a link opens (`?partita=…&gioco=…`) |
| `src/providers.ts` | Provider presets; `access` = `preflight` (CORS checked) until a request with a key works from a browser, then `works` or `broken`. Hosts must match `PROVIDER_HOSTS` in `core/http.py` (the CSP) |
| `src/models.ts` | The player's model (AI SDK): `createModel`, `listModels`, `testConnection`, `explain` (failures in Italian) |
| `src/settings.ts` | Settings in `localStorage`; the key in `sessionStorage`, or `localStorage` on opt-in, never both |
| `src/loop.ts` | The turn loop (`runTurn`), domain-agnostic, no UI: prefetch, follow-up retry, direct refusal and silence, depth, the model call |
| `src/adapter.ts` | assistant-ui `ChatModelAdapter`: rebuilds window and memory from the earlier answers' metadata (so edit and regenerate stay right), runs the loop, explains failures |
| `src/zod-jitless.ts` | Imported first: keeps zod from probing `eval`, which the CSP blocks |
| `src/numbers.ts`, `src/ruleLinks.ts` | The number check (and worked sums); «§» links and the ruleset view's anchors |
| `src/live-rules.test.ts` | L'Arbitro's answer checks with a real model (opt-in) |
| `src/App.tsx`, `src/components/` | Tabs (one runtime and thread per tab), thread, settings dialog, the ruleset view |

## The player's games

- **Served under a prefix.** Behind the site's proxy the page is at `/assistant/`. The build uses relative asset URLs (`base: "./"`), the server sends `index.html` with `<base href="{PUBLIC_PATH}/">` (`PUBLIC_PATH=/assistant` in production) and the CSP allows `base-uri 'self'`; `src/base.ts` turns routes and API paths into URLs. Before this the page was blank on the server (its assets were asked at the site's root).
- **The login is the site's.** On the same origin the page reads the site's session (`quorma.session`, written by `Quorma/src/lib/auth.ts`; not the demo session, not an admin) and exchanges it at `POST {SITE_API}/auth/service-token` for the 15-minute token l'Arbitro needs for the player's games and cards (`setAuthProvider`). `/health` gives `player.login` (`SITE_API=/api` in production; null locally, where the button stays disabled). Logged in: the header shows the player's name and the Regole tab suggests «Com'è andata la mia ultima partita?»; a refusal of kind `login` shows «Accedi a QUORMA» (the site's `/accedi`).
- **The game of the conversation.** Every result about a game carries `match`; the page keeps it in the answer's metadata and sends it with the next prefetch, so «E al turno 4?» stays on that game (the server picks another one when the question names it). `forModel` hides it from the model.
- **A link that opens a game:** `?partita=<seriesId>&gioco=<n>` opens the Regole tab on it, says so under the title, and suggests «Spiegami questa partita».

## Security

- Strict CSP from the server (`script-src 'self'`, `connect-src` = this origin + the preset hosts + local Ollama/LM Studio + `CSP_CONNECT_EXTRA`), no third-party scripts, fonts or CDN.
- Markdown is rendered without raw HTML.
- The key never reaches the lorekeeper. Tool results go to the player's provider: said in the settings panel.

## Measured: the loop with Ollama (2026-11-27)

`src/live.test.ts`: the two built-in conversations of `client_check.py` (5 turns) through the page's loop, `qwen2.5:7b-instruct` on Ollama, persona, window 4, hybrid search. **Run 1: 5/5. Run 2: 5/5 answers right by the same patterns**, but one model call stalled for about 17 minutes, so the test timed out. Both follow-ups carried the referent (`about` = «YLM-66 «Sei Dita»», «Lorna, Memoria in Anticipo»); "E tu da che parte stai?" got the fixed self-introduction without a model call. Voice slips seen: «Ciò che l'atto lascia intendere» copied from the record's label, and once «puoi chiedere specificando il titolo».

**Same conversations, against a keyword-only lorekeeper** (`EMBED_URL=off` on port 8091): **text mode 5/5 in 13 s, tools mode 5/5 in 19 s**, versus 50 s (and one 17-minute stall) with hybrid search on the same GPU. In text mode the faction follow-up's first search is a silence (keyword search finds nothing for a bare follow-up) and the retry with `about` finds the card, as designed.

**Embeddings and chat on one GPU.** With hybrid search each `search_lore` took about 3 s (it is milliseconds with the embedding model warm): Ollama appears to swap bge-m3 and qwen in and out of video memory every turn, and once stalled. For a demo on one machine: run the lorekeeper keyword-only (`EMBED_URL=off`), or keep the embeddings off the GPU (a lorekeeper setting to add: Ollama options for `/api/embed`, such as `num_gpu: 0`). The keyword-only runs above support the explanation. Not yet decided.

## Browser check (2026-11-27)

The container (`docker compose up --build lorekeeper`, `EMBED_URL=off`) in headless Edge, driven by a puppeteer script outside the repo: first load, a question through Ollama (`qwen2.5:7b-instruct`, about 6 s, "Fonti" shown), a rules question (refusal in 17 ms, no model call), "Prova connessione" (tools used), the Regole tab, and "Nessun modello" after a reload. **No console errors, no failed requests, no page errors, no CSP violations.** Also checked from the container: `/regole` answers the page, a missing asset is a 404, the CSP header is on every response, `POST /mcp` `initialize` answers.

One CSP violation was found and fixed: zod (under the AI SDK) probes `Function("")` while the modules load. The CSP blocked it as intended and zod fell back, but it showed on every load. `src/zod-jitless.ts`, imported first, sets zod's `jitless` before zod loads.

## Measured in the page (2026-11-28)

A simple check: the page served by `python -m lorekeeper` (`EMBED_URL=off`, `DISCLOSURE=progressive`), headless Edge, Ollama `qwen2.5:7b-instruct` (as a `num_batch 128` copy), settings as the player gets them (persona, window 6, tools on).

| Question | Calls | Time | Answer |
|---|---|---|---|
| «Chi è Sei Dita?» | `search_lore` | 13.5 s (model loading) | right: YLMOR, Potenze Artificiali, the attributed quote, the open mystery |
| «A quale fazione appartiene?» | `search_lore`, then again with `about` = «YLM-66 «Sei Dita»» | 3.6 s | right: Potenze Artificiali, YLMOR |
| «Quanto danno fa Nono?» | `search_lore` (refusal) | 0.3 s, no model call | the rules refusal in voice; no hand-off button, as intended while Regole is "in arrivo" |

"Fonti" shown under both answers, no console or page errors. One known slip came back: «Ciò che l'atto lascia intendere» copied from the record's label. The user tested Ollama and Gemini by hand in their browser. Not measured: the full 14 questions and 5-turn conversations by hand, and the other cloud presets.

## Browser check: the Regole tab (2026-11-28)

Headless Edge on the built page (`python -m lorekeeper`, keyword-only), «Nessun modello»: the tab opens with «Risponde dal regolamento v1.0-alpha, dati del 2026-11-25», the suggestions and «Leggi il regolamento»; «Cosa fa ARACNO?» shows the card sheet and Letale; «Come si calcola lo spill?» lists §9.7, §9.6 and the multipliers, the sources linking to `/regole/testo#r-9.7` and `#r-9.6`; «Chi è Lorna?» gets the lore refusal with «Chiedilo all'Archivio», which opens the Archivio with the question filled in; `/regole/testo#r-9.6` shows the 79 rules and 4 tables with §9.6 highlighted, the Regole tab active. No console errors, no failed requests, no CSP violations. Not checked in the browser: an answer from a model (the number check is covered by Vitest with the AI SDK's mock model).

## Measured: l'Arbitro with Ollama (2026-11-28)

`src/live-rules.test.ts` (opt-in: `LK_LIVE=1`, `LK_TRANSCRIPT=<file>` for the answers): 12 cases through the page's loop, `qwen2.5:7b-instruct` on Ollama (`num_batch` 128), persona, tools on, keyword-only server. Each case is judged on the first result's status, words the answer must and must not contain, and the number check.

| Run | Result | What changed before it |
|---|---|---|
| 1 | 18/24 | — |
| 2 | 20/24 | Regole d'Oro no longer attached to every result; a line against computing when the question has the player's numbers |
| 3 | **24/24** | a named keyword comes with at most one other block; the page marks a worked sum; `version` counts for the number check |
| 4 (2026-11-29) | 22/24 | the ruleset rewritten («In breve», glossary, examples, new numbering); both misses on «no computing» |
| 5 (2026-11-29) | **24/24** | the rules' «Esempio» blocks kept out of what the model receives (`examples` field, shown only in the reading view) |

- **The Regole d'Oro attached to every result hurt.** The 7B model ended answers with «Regola d'Oro 1» and called other rules «Regola d'Oro §2.3» or «Regola d'Oro 3.1.1» (also seen by hand in the page). They are now searched like any rule: «In che ordine si applicano i modificatori?» finds Regola d'Oro 2 and answers from it.
- **The model computes the player's case** («(3000 − 2000) × 1,1 = 1100») although the result says not to, and its numbers can happen to be in the sources (1000, 1100), so the number check alone does not see it. The page now marks any worked sum («Contiene un calcolo…»): marked in both runs.
- **A keyword with four blocks**: the model said Letale «si trova nel paragrafo 4.6» because §4.6 came along. With the keyword and one other block, the answers cite the keyword.
- **The number check caught an invention**: «la regola con il numero 3.8» for Letale (run 3) was marked «Numeri da verificare: 3.8».
- **A worked example in a rule teaches the model to compute** (2026-11-29). With §9.6's example (3000 ATK, 1800 DEF, ×2) in the rule, «no computing» passed 6/10 and one sum went unmarked; without it, 8/10, every sum marked. The pack now keeps «Esempio» blocks in `examples`, which only the reading view shows. The misses left invent a subfaction advantage the question never gave (3000 × 1,1 = 3300).
- Still seen: a follow-up answer adding an irrelevant line from the results; answers 2-7 s, the first about 7 s while the model loads.
- **Cloud models**: tested by hand by the user in the page. **Not measured**: «whole ruleset in the prompt» against retrieval for large models (the page has no such mode).

## Known

- Presets not yet tested from a browser with a key: Claude, OpenRouter, DeepSeek, OpenAI, Groq, Mistral (CORS preflight only), LM Studio and Custom (nothing). `docs/KNOWN-ISSUES.md`, `2026-11-28-lorekeeper-presets-untested`.

- The bundle is about 2 MB (540 KB gzipped): assistant-ui and the four AI SDK providers. Fine for a local demo; before hosting, load each provider only when chosen (dynamic `import()`).
- Firefox not checked (not installed on the development machine).
- The compose file defaults to `DISCLOSURE=full`: answers can include the deeper record ("In profondità"). The local default is `progressive`.
