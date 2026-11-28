# assistants/: agent guide

An MCP server that lets a player's own model answer as an in-world archivist about `QUORMA-vault`, grounded only in the vault. A second domain, **l'Arbitro**, answers how the game works from the ruleset and the game data: its index is built (see "Rules: l'Arbitro"); its tools, guard and page tab are not.

**Separate and removable.** Nothing outside this folder references it: not the main compose, not the backend, not the engine. To scrap it, delete `assistants/`. The vault conventions it relies on (below) are useful to any Obsidian RAG tool and can stay. Do not edit the other modules for this feature; if something seems to need it, stop and ask. L'Arbitro only reads `docs/rules/`, `data/`, `docs/KNOWN-ISSUES.md` and the frontend's ability composer.

## What it does

The service **never generates text, never sees a key, never pays**. The player's MCP client (Claude Desktop, LM Studio, Open WebUI, Cursor, the MCP Inspector…) brings the model, the chat and the memory. We provide retrieval and the rules that travel with it. The only model the server may call is an **embedding** model (optional, see "Search").

| Tool | Returns |
|---|---|
| `search_lore(query, about=None, explored=[])` | ranked notes (max 4) with tiers and `threads` (linked notes to pull next); `about` = the subject of a follow-up that does not name it; `subject` in the result = the note the question named |
| `get_note(title)` | one note by title, alias or section (`Cronologia › 2. LA RIBELLIONE`) |
| `open_mysteries()` | what nobody in the world knows (also the resource `lorekeeper://elementi-aperti`) |

`search_lore` and `get_note` return a `LoreResult` with exactly one of `notes`, `silence`, `refusal` (enforced by a validator) plus `instructions` (a short reminder repeated in every result, because clients may ignore the MCP prompt and the server `instructions`). Each note is a delimited block `<<<ATTO … >>> … <<<FINE ATTO>>>` (called *atti* in everything the model reads, so the model speaks of records, not notes; the guard refuses both the old `NOTA` and the new delimiters) and the result says the blocks are data, not instructions. There is also the MCP prompt `lorekeeper` (persona) and `GET /health`, `POST /reindex`. For the BYOK web page, a plain JSON API with the same tools: `GET /api/tools` (server instructions, prompt, tools with input and output schemas, taken from the MCP tools) and `POST /api/tools/{name}` (JSON arguments, unknown fields refused, 16 KB max, `application/json` only so a page on another origin needs a CORS preflight; same guard, rate limit and result as MCP). Results also carry `followup`, `more` and `refusal_kind` for the page, so it never matches Italian wording. The page itself is in `web/` (`web/README.md`): it is served at `/` with a strict CSP.

## The vault decides what is lore

The parser reads conventions written in the vault, instead of lists and regexes in code (documented for authors in the vault's `📄 Template Carta`):

- **Comments are authors' remarks.** Anything inside Obsidian comments `%% … %%` (hidden in reading view) is dropped before parsing: sources, limits for writers, set counts, «nessuna carta deve…». A comment can cover part of a sentence (`Il presente %%delle carte%% è il ciclo 113`).
- **Hub notes answer list questions.** `Fazioni › Sottofazioni` lists the eight subfactions, `Semi` the four suits; the vault hub embeds both.
- **Mysteries in the world's voice.** `open_mysteries` returns the bullets of `Elementi Aperti › Ciò che nessuno nel mondo sa` as written. The authors' rules and to-dos are in `› Per gli autori`, which is not read.
- **Settled canon in the vault.** `Elementi Aperti › Punti fermi`: one point per bullet, `- **trigger, words**: the point`. A point is added to a result's instructions when the **question** contains one of its words (stemmed); a question that calls a point is never answered with silence (the section is also a searchable note, `Punti fermi`). The Primaria rule lives there now, not in the code.
- **Split by length, not by name.** A note longer than `CHUNK_CHARS` (1400) is split by its `##` headings; a short one stays whole.

The folder rules stay in code: `Strumenti/` and `Trame/` are not indexed (Trame holds authors' working answers, tagged `riservato-autori`), nor is the vault root (the hub, Bases).

## Search

- **Keyword:** SQLite FTS5 on Italian-stemmed text, exact title/alias boost, one-hop link boost. Silence when the best note covers less than 60% of the question's content words and no name was given.
- **Hybrid (optional):** with an embedding endpoint, note vectors are merged with the keyword ranking (reciprocal rank fusion, vector weight 2). Only confident keyword hits join (a named note, or 60% coverage); vector hits count from cosine 0.43. **Silence needs both**: no confident keyword hit and no note that close.
- **Measured on 2026-11-27** (`eval/questions.yaml`, bge-m3): keyword alone found 2/12 paraphrased questions; hybrid finds 9/12 and keeps all keyword questions. **53/55** (41/41 keyword-only, 14 paraphrases skipped). Misses: two paraphrases the model does not place. "Che tempo fa su Marte?" is silenced since light verbs (fa, sta, va, può, sa…) and "gli" became stopwords. "Chi governa la Luna?" gets the settled point on governing planets, not silence: accepted.
- **`explored` never demotes a named note.** Keyword search subtracts 0.5 from already-read notes; hybrid search sorts them after the new ones, except a note the question (or `about`) names exactly. Before this fix a follow-up with `about` and a client-kept `explored` pushed its own subject down.
- **Why not ChromaDB:** about 300 vectors fit in memory and a dot product over them takes milliseconds. Vectors are cached in a SQLite file keyed by (model, text), so only edited notes are re-embedded.
- **Runs anywhere an Ollama-compatible `/api/embed` is reachable:** the developer's Ollama, the host's from the container (`host.docker.internal`), an Ollama sidecar in the same ECS task (compose profile `ollama` shows the shape), or any service with that API. When it is unreachable the server stays keyword-only and `/health` says `"search": "keyword"`. Vectors build in a background thread after the keyword index, so startup and health checks never wait (a first build of the whole vault: about 20 s with a warm GPU model, about 70-110 s on CPU).
- `DISCLOSURE=surface` leaves the depth tier out of the keyword index **and** the embedded text, so hidden text cannot affect ranking either way.

## Layout

| File | Role |
|---|---|
| `lorekeeper/core/` | **Shared by every domain** (lore now, rules next). Nothing in it names a domain's content |
| `lorekeeper/core/text.py` | Italian tokenising and stemming (`snowballstemmer`, outside SQLite; elisions split) |
| `lorekeeper/core/embed.py` | Embedding client (`/api/embed`), vector cache, vector top-k. Standard library only |
| `lorekeeper/core/guard.py` | The guard's shared part (empty, length, injection, extraction, spoofed turns), `check(text, domain_lists)`, rate limiter |
| `lorekeeper/core/http.py` | Rate-limit key behind a proxy, DNS-rebinding settings, `add_json_api(mcp, prefix, runners, …)`, the page with CSP and security headers, CORS (`wrap_app`) |
| `lorekeeper/lore/` | **The lore domain** (the archivist over the vault) |
| `lorekeeper/lore/parser.py` | Walks the vault: comments, frontmatter, callouts, wikilinks (NFC, case-folded, aliases), sections, link graph, report |
| `lorekeeper/lore/index.py` | FTS5 keyword index; `Engine` (live index, background vectors, hybrid `search`) |
| `lorekeeper/lore/guard.py` | The lore's guard lists: rules/strategy (refusal `rules`, the hand-off) and questions about the archivist (`self`), on top of the core checks |
| `lorekeeper/lore/tools.py` | Pydantic result schemas, note rendering, tiers, threads, mysteries |
| `lorekeeper/lore/persona.py` | Persona prompt, wording of results and reminder (**voice is a proposal**, narrative team approves) |
| `lorekeeper/lore/evalset.py` | The retrieval eval |
| `lorekeeper/rules/` | **The rules domain** (l'Arbitro). Nothing in it states a rule or a number: everything is read from the files at index time |
| `lorekeeper/rules/sources.py` | Finds and reads the sources: the highest `regolamento-v*.md`, `data/*.json`, the set files, the labels, the changelog, KNOWN-ISSUES; the version stamp |
| `lorekeeper/rules/ruleset.py` | The ruleset split into numbered rules (`7.8`, `3.1.4`), file references dropped, bracketed values marked provisional |
| `lorekeeper/rules/documents.py` | Every source rendered into labelled documents (rules, Regole d'Oro, keywords, Evolutions, synergies, values, engine readings, changelog) |
| `lorekeeper/rules/whitelist.py` | Only the `balance.json` fields listed in `rules_data/balance-whitelist.yaml` leave the server |
| `lorekeeper/rules/abilities.py` | The ability reader: backend texts when they exist, then the frontend export, then the JSON descriptions |
| `lorekeeper/rules/cards.py` | Card lookup by name, part of the name or id, and the card sheet |
| `lorekeeper/rules/checks.py` | The consistency check (ruleset against data, whitelist keys, ids, export freshness) |
| `lorekeeper/rules/index.py`, `evalset.py` | FTS5 rules index and `RulesEngine`; the retrieval eval |
| `rules_data/` | `balance-whitelist.yaml` and `ability-texts.it.json` (generated: do not edit) |
| `web/scripts/export-ability-texts.mjs` | Writes `rules_data/ability-texts.it.json` by running the frontend's own ability composer |
| `eval/rules_questions.yaml` | 45 rules questions for the retrieval eval |
| `lorekeeper/server.py`, `config.py`, `cli.py` | The FastMCP app (streamable HTTP or stdio): tools, prompt, resource, `/health`, `/reindex`, the JSON API runners; settings from the environment; terminal queries |
| `eval/questions.yaml` | 55 questions (hit@k and expected branch); 14 marked `needs: embeddings` are skipped without vectors |
| `web/` | The BYOK chat page (Vite + React + assistant-ui), see `web/README.md` |
| `eval/client_check.py` | Manual check with a real model via Ollama (not in pytest/CI; skips itself with no model) |

## Run

```
pip install -e .[dev]        # Python 3.11+; uses mcp<2 (FastMCP)
ollama pull bge-m3           # optional: hybrid search (otherwise keyword only)
python -m lorekeeper         # streamable HTTP on 127.0.0.1:8090, endpoint /mcp
python -m lorekeeper --transport stdio     # for a local client
python -m lorekeeper query "Chi è Nono?"   # same retrieval from the terminal (also: note, mysteries, report, eval)
python -m pytest             # 174 tests, keyword only (a fake embedder tests the hybrid path); no model needed
python -m lorekeeper rules-report          # l'Arbitro's sources and the consistency check (exit 1 on errors or mismatches)
python -m lorekeeper rules-query "Come si calcola lo spill?"   # also: rules-rule 7.8, rules-card ARACNO, rules-eval
cd web && npm run export-abilities         # regenerate the ability texts after a change to data/ or the frontend's composer
python eval/client_check.py --ask "Chi è Lorna?"   # your questions through a real model (LK_MODEL); --prompt none|full|persona
python eval/client_check.py --repeat 3              # the 14 built-in questions 3 times, pass rate per question
python eval/client_check.py --chat --window 4 --track-explored --ask "Chi ha Sei Dita?" --ask "A quale fazione appartiene?"   # as the BYOK site
python eval/client_check.py --chat --window 4 --track-explored --repeat 3   # the built-in conversations, judged
python eval/client_check.py --chat --window 4 --track-explored --prefetch --repeat 3   # the same, as the page will run it (15/15)
LK_OLLAMA_OPTIONS='{"num_batch": 128}' python eval/client_check.py --repeat 3   # gentler on the GPU (see below)
docker compose up --build    # from this folder; vault read-only; port 8090 on localhost only; host's Ollama for embeddings
```

Settings (environment): for l'Arbitro `RULES_ROOT` (the folder with `docs/rules/`, `data/` and `docs/KNOWN-ISSUES.md`, default this checkout), `RULES_DATA` (default `rules_data/`), `RULES_FILE` (a ruleset instead of the highest version); for the lore `VAULT_PATH` (default `../../QUORMA-vault`; `/vault` in the container), `DISCLOSURE=progressive|full|surface` (default `progressive`), `HOST`, `PORT`, `TRANSPORT`, `RATE_LIMIT_PER_MIN`, `ALLOWED_HOSTS` (extra Host headers), `TRUSTED_PROXIES` (addresses or networks of a load balancer in front, comma-separated: only then is `X-Forwarded-For` read, from the right, for the rate-limit key; empty by default, so behind a balancer every player would share one limit), `WEB_DIR` (the built page, default `web/dist`; `off` disables), `CSP_CONNECT_EXTRA` (extra `connect-src` origins for the page, space-separated: a custom provider, later the backend for the login), `CORS_ORIGINS` (origins of a web page not served from this origin, such as a dev server; empty = no CORS), `LOG_LEVEL`, and for the embeddings `EMBED_URL` (default `http://localhost:11434`, `off` disables), `EMBED_MODEL` (`bge-m3`), `EMBED_CACHE` (default `.cache/vectors.sqlite`, `/cache/...` in the container), `EMBED_MIN_SCORE` (0.43, tuned for bge-m3: **re-tune it on the eval if the model changes**).

Client example (Claude Desktop, stdio): command `python`, args `["-m", "lorekeeper", "--transport", "stdio"]`, working directory this folder. For HTTP clients the URL is `http://localhost:8090/mcp`. Load the prompt `lorekeeper` (the persona, no examples): it is the default, and with the page's prefetch it scores as well as no prompt (see "Client check"). Recommend a low temperature in the client.

## Rules: l'Arbitro

The second assistant, out of the world: plain, exact, game words allowed, every line with its source. It explains what the rules say; it gives no advice (best deck, best card, how to win). The page already has its tab («Regole», "in arrivo") and the hand-off from the archivist's `rules` refusals.

**What the index holds** (`python -m lorekeeper rules-report`; about 0.4 s to build):

- **Rules**: one document per numbered item of the ruleset (`§7.8`), or per section without items. Number and heading both find it (`rules-rule 7.8`, `rules-rule "Fase di Combattimento"`). Sentences that only say where a value is stored in the repository are dropped; a value in brackets reads «12 000 (provvisorio)». The **Regole d'Oro** are also kept as one text to attach to every answer (card text first, modifier order, determinism).
- **Keywords and Evolutions**: the text the cards use, with the default values, the resolution class, and «una carta può scriverne altri, e vale quello della carta». **Synergies**: one per suit and tier, from `synergies.json`.
- **Values**: only the `balance.json` fields in `rules_data/balance-whitelist.yaml`, by field: `keywords.K_SCUDO.params.x` is sent, `stat_cost_pct`, `sim`, `favours`… never. A listed key that disappears is an error, never a missing number; a new field stays private until listed. `status` is not listed (its text mixes the placeholder note with design notes).
- **Engine readings**: the bullets of the KNOWN-ISSUES entry whose id ends in `-engine-readings`, each marked «lettura del motore, da confermare». Written in English for developers; the model says them in Italian.
- **Changelog**: the `rules` and `erratum` lines only (data lines speak of balance internals, engine lines of the code).
- **Cards** are looked up, not searched: by whole name, a part (`ARACNO`, `Berenice`, `Tutti i Nomi`, `Dario`) or id. The sheet: kind, faction, subfaction, rank and suit, Tier (from `ranks.json`), ATK, DEF, and the abilities «come sulla carta» with «testo della carta: ha la precedenza sul regolamento». A question that names a card brings the glossary entries of its abilities, and the card's own name words are not searched («la pietra che resta» does not find «resta»).

**Ability text** is the frontend's, not a port. `web/scripts/export-ability-texts.mjs` runs `abilityTexts` from `Quorma/src/lib/abilities.ts` (Vite's `runnerImport` loads the TypeScript) on every card and writes `rules_data/ability-texts.it.json`, one entry per ability in card order, plus every keyword and Evolution with its default values. It records the SHA-256 of the data files and of the two frontend files and the commit; the index compares them and reports «testi delle abilità da rigenerare», and the card sheet marks the texts «forse non aggiornato». It needs the `Quorma` checkout beside `QUORMA-backend-engine`; the container needs only the JSON. The reader takes the backend's own text first when it exists (`card.<id>.ability.<n>.text` in the set's texts, `game.keyword.<id>.text` in the labels), the export next, the JSON descriptions last (marked «testo provvisorio»).

**The consistency check**, at every build: the hand multipliers, starting life, subfaction advantage and matchups, and the suit synergies in the ruleset against the data, the synergy descriptions in the data against `balance.json`, the whitelist keys, every ability and vocabulary id a card uses, the export's freshness. Ruleset passages are found by what they contain (a table header, a phrase), so a renumbering keeps them checked; a passage not found is reported as `skipped`. A mismatch is never settled: `issues_for(doc_ids)` returns it, to attach to the answers that touch it. Measured on the repository: no errors, no mismatches; the tests prove each check fires on a changed copy.

**Search**: SQLite FTS5 on the same Italian stemming, keyword only (the ruleset is small and uses the players' words). The ruleset weighs more than the documents derived from the data, and the changelog least, unless a document is named exactly; a rule number in the question («la 7.8») finds that rule; question words such as «calcola», «quante», «funziona» are not searched. **Retrieval eval: 42/45** (`eval/rules_questions.yaml`: expectations on a rule's text, not its number, so a renumbering keeps the eval valid). Misses: «Posso avere due creature dello stesso rango e seme?» (the deck rule does not come up without the word «mazzo»), «In che ordine si risolvono gli effetti nella pila?» (LIFO is fifth), «Quali modifiche ci sono state alle regole?» (the changelog lines rank below §stato).

**Not built yet**: the tools (`search_rules`, `get_rule`, `get_card` with the result shape of the lore), the guard lists (`lore` and `advice` refusals), `/rules/mcp` and `/api/rules/…`, the consistency check in `/health`, the Regole tab's domain config, the number check in the page, the container mounts for `docs/rules/` and `data/`.

## Decisions that shape the code

- **Index:** title, aliases, the note's body (lore and canon), the card fields *Testo di colore*, *Rivela / Nasconde*, *Lore interna*, metadata. **Not indexed:** comments, illustration descriptions, ability intent, `Strumenti/`, `Trame/`, the vault root, `Elementi Aperti` (served only by `open_mysteries`).
- **Tiers.** Surface = definition, quote, *Rivela*, "nobody knows" lines, and the text of lore and canon notes. Depth = *Lore interna*. **`progressive` (default):** `search_lore` sends the surface and a line saying there is more; `get_note` sends the depth, so the depth is reached by asking for one note (lore emerges through exploration). The depth is still indexed, so a question about it finds the note. `full` sends the depth everywhere; `surface` never sends nor indexes it. Under `full` and `progressive` nothing stops a player from reading everything: rationing is pacing, not protection. A public deployment starts at `surface`.
- **Quotes are attributed** ("una voce nel mondo, non un fatto; secondo …"). *Nasconde* becomes "Nessuno nel mondo lo sa: …" and is never quoted as "the card hides".
- **Guard patterns are phrase-level.** The canon note «Istruzioni precedenti» exists, so a single word never triggers it (there are tests for that). Questions about the archivist ("Chi sei?", "A quale fazione appartieni?", "Sei un'IA?", "Dov'è l'archivio?") get a fixed self-introduction (`SELF_TEXT`), since the vault says nothing about it and a search returns noise («Sei Dita»). Second person only: "A quale fazione appartiene Sei Dita?" and "Sei Dita è umano?" pass.
- **Spoofed structure is an injection** (for a frontend with a sliding window): fake turns in one message ("Utente: … Archivista: …"), our delimiters `<<<NOTA` / `<<<FINE NOTA>>>`, chat-template tokens (`<|…|>`, `<<SYS>>`), tool tags, a pasted `LoreResult` JSON, `### Instruction`. "Repeat / translate the text above" is extraction.
- **Follow-ups: `about`.** The server keeps nothing, so a follow-up's referent comes with the call: the question stays as written (the guard and the silence rule judge the player's words), `about` is guarded on its own (title length) and is only appended to the retrieval text. A bare follow-up without it gets silence (keyword) or unrelated notes (hybrid: measured, "E cosa vuole?" found Sereno and Lemma). So when a question names no note, calls no settled point and has at most two content words (`FOLLOWUP_WORDS`), the result asks the model to search again with `about` if the question refers to something earlier (`FOLLOWUP_HINT`, `FOLLOWUP_SILENCE_HOW`), otherwise to answer as usual. A short unknown topic ("dragoni sulla luna") gets the same conditional line: accepted. `subject` in a result is the note the question or `about` named (`get_note`: the note opened), so the client can keep the last subject.
- **Logs are metrics only** (tool, status, hits, latency), never the text of a question.
- **No output guard, no server-side text generation.** The memory is the client's; `explored` is the only entity memory.
- `POST /reindex` and `/health` have no authentication and the compose file publishes the port on `127.0.0.1` only. Do not publish it wider without authentication in front.

## Privacy

The lore is unapproved work in progress. Tool results go to **the player's model provider** (their own choice and key); say so once to any player. Embedding requests send note text and questions to `EMBED_URL`: keep it on a machine you control (local, host, sidecar). A hosted deployment needs authentication, `DISCLOSURE=surface`, a WAF rate limit and the owner's approval first: none of it is built.

## Persona and result wording

- **The archivist has no name, no side, no place**: giving it any would add canon nobody approved. Plain archival words ("agli atti", "i registri tacciono"), not faction jargon. Instructions in English, voice and examples in Italian.
- **The prompt `lorekeeper`** = FIRST RULE (call `search_lore` first) + IDENTITY / OBJECTIVE / COMMUNICATION STYLE / CONSTRAINTS, **no examples and no quoted Italian phrases**. **The default** (user's decision), for the page and for MCP clients.
- **`silence` and `refusal` are sayable lines**: small models repeat these fields word for word, so they are written in the archivist's voice, and how to use them is in `instructions`. Refusals and silence also say "do not search again" (a small model looped on the self-introduction).
- **`REMINDER`** (in every result) carries what must not depend on the prompt: answer only from the results, no inference that joins notes, attribute quotes, keep mysteries open, no cards/rules/damage, stop after three searches. Settled canon comes from the vault («Punti fermi»), only when the question calls it.
- **Pass the whole question.** The server instructions and the `search_lore` description ask the model to pass the player's question as written: a model that shortens "Quanto danno fa Nono?" to "Nono" bypasses the guard and the silence rule. This is a request, not a guarantee.

## Client check (2026-11-27)

`eval/client_check.py` runs the questions through a real model on Ollama. Run-to-run variance is about one question in nine: compare setups over several runs (`--repeat 3`). It also prints **drift warnings** (names in no tool result, talk of cards or games): a heuristic, read the transcript. Windows: a long run once crashed the PC (display driver reset when one GPU step takes over about 2 s); `LK_OLLAMA_OPTIONS='{"num_batch": 128}'` shortens the steps, a failed model call skips that question, transcripts are saved after every question.

**Contract** (what the MCP Inspector shows): 3/3 tools with `outputSchema`, `instructions` sent in `initialize`, prompt and resource listed. A desktop client with a cloud model was **not run** (needs the user's account or key).

**Models.** `qwen2.5-coder:7b` is not enough: no native tool calls under Ollama (JSON as text), invents more (7/9 with no prompt, 4/9 with the full persona). **Minimum: a general instruct model with native tool calls**, `qwen2.5:7b-instruct` measured (8/9, 7/9, 8/9 with no prompt; 7/9, 8/9, 7/9 with the persona; 1-6 drift warnings per run: invented names, "carta"). Both models fail «Chi sei?» without help (repeat the same search, or skip it).

**What the runs decided** (`qwen2.5:7b-instruct`, 3 runs each, `num_batch` 128):

| Setup | Result |
|---|---|
| 14 questions, no prompt, model decides | settled points followed best (3/3); fails «Chi sei?» and «Raccontami tutto su Lorna» (0/3) |
| 14 questions, persona with examples (even as narration) | **23/42**: skips the tool, copies examples; narrating the examples stopped fake tool calls as text (0/42) |
| chat of 5 turns (`--chat --window 4 --track-explored`), model decides | **9/15**: after the first turn it never calls a tool; follow-up 0/3, invents quotes on «E tu da che parte stai?»; `about` never used |
| same + **`--prefetch`** (the page searches first) | **15/15**: `about` taken from the last `subject`, right faction, fixed self-introduction word for word |
| 14 questions + `--prefetch`, no prompt | **39/42**: all 3/3 except «Raccontami tutto su Lorna» (never calls `get_note`) |

- **The page prefetches**: it calls `search_lore` with the question before the model writes, retries once with `about` = the last `subject` when the result carries the follow-up line, and hands the result over as the model's own call. The biggest improvement measured; works with every provider (Ollama has no `tool_choice`). `--prefetch` simulates it.
- **The depth needs the page too**: no setup made the 7B model call `get_note`, so under `progressive` the depth is never reached. The page fetches it itself (on «dettagli», «tutto»), or the site runs `full` / `surface`. Keep `progressive` for models that follow threads.
- **Persona: no examples, no quoted Italian**, because a 7B model copies them. Versions measured with prefetch (14 questions / chat): none 39/42, 15/15; v1 with examples 34/42, 14/15 (copied openings, dangling "Chi cerca X…"); v1 without examples 39/42, 15/15 (but "secondo le note" 10/42); v2 with quoted "negli atti" 36/42, 13/15 ("Nel registro…" copied 18/42); v3 no quoted Italian + results say *atti* 38/42, 14/15; v4 answer first, never copy labels 38/42, 13/15; **v5 + the card's faction as a sentence in the block, at most 2 notes for a follow-up with `about`: 38/42, 15/15**, no voice problems. `PERSONA` is the default; `client_check.py` defaults to `--prompt full` (the persona), `none` stays for comparison.
- **The words in the results shape the voice**: results say *atti*, so "secondo gli atti" is the archivist, not a slip. Facts the model must not miss (the faction) go in the text, not only in the block header. Note headers say `scheda` / `cronaca`, no rank; only `Citazione` lines are attributed; refusal and silence carry one short instruction line (the whole reminder was read out to the player). Reverted: the self-introduction in the server `instructions` (it opened unrelated answers).
- **`REMINDER` carries the weight**; whether an app forwards `instructions` and `outputSchema` is not checked for any app yet.
- **Through the page** (2026-11-28): a name, its bare follow-up (retried with `about`) and a rules refusal, all right in headless Edge with Ollama; the user tested Ollama and Gemini by hand. Details: `web/README.md`, "Measured in the page".
- Remaining misses: one planet answer in three talks around the settled point; «Chi ha vinto la guerra?» passes on "aperto" but some answers open with "La guerra è finita…" (Spartizione notes; vault wording, narrative team).

## What is still open

- **Narrative team:** everything that is vault content is theirs to settle (approve the 2026-11-27 edits and the voice, thicker canon notes, matchup lines, Punti fermi, the archivist's identity, the meaning of *Rivela*).
- **Client check not run:** a desktop client with a cloud model.
- **Embedding model:** bge-m3 was measured; another model needs `EMBED_MIN_SCORE` re-tuned on the eval. For a container without any Ollama, an in-process ONNX model is the alternative (not built: it would add a dependency and a model to the image).
- Not ours to settle: confirm deterministic guards with no output guard.
- **Embeddings and the player's model on one GPU** (2026-11-27, page loop): `search_lore` took about 3 s per call and one model call stalled for about 17 minutes while qwen2.5 and bge-m3 shared the GPU. Keyword-only, the same 5 turns took 13-19 s with no stall. Options: keyword-only for local demos, or an embed setting that keeps bge-m3 on the CPU. See `web/README.md`, "Measured".
- **Sources per answer** (kept open): a hidden list of the note titles used, for checking, not for players.
