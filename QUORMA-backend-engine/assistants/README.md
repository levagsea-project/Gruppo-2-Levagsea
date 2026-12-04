# assistants

Un servizio Python separato e rimovibile (pacchetto `lorekeeper`) con due assistenti: **l'Archivista**, che risponde
sulla lore partendo da `QUORMA-vault`, e **l'Arbitro**, che spiega come funziona il gioco partendo dal regolamento e
dai dati di gioco. Il servizio non genera testo e non vede chiavi: le risposte le scrive il modello del giocatore (una
sua chiave API o il suo Ollama, dal browser o da un client MCP), il server cerca soltanto. Dallo stesso container
arriva anche una pagina di chat (`web/`). Nessun'altra parte del progetto dipende da lui. Guida per chi modifica il
codice: `AGENTS.md` (in inglese).

## Avvio in locale

Con Docker, da `QUORMA-backend-engine/` (il vault deve stare accanto, in `../QUORMA-vault`):

```
docker compose up --build lorekeeper                          # solo ricerca per parole chiave
docker compose --profile embeddings up --build lorekeeper     # più Ollama per la ricerca ibrida (scarica bge-m3, circa 1,2 GB, una volta)
EMBED_URL=http://host.docker.internal:11434 docker compose up --build lorekeeper   # oppure l'Ollama del PC
```

Pagina di chat, API e MCP su `http://127.0.0.1:8090/` (`/mcp` per l'archivista, `/rules/mcp` per l'Arbitro,
`/health`). La porta è pubblicata solo su localhost: `/reindex` non ha autenticazione.

Senza Docker (Python 3.11+, da questa cartella):

```
pip install -e .[dev]
ollama pull bge-m3               # facoltativo: ricerca ibrida
python -m lorekeeper             # HTTP su 127.0.0.1:8090
python -m lorekeeper --transport stdio            # per un client MCP locale (--domain rules per l'Arbitro)
python -m lorekeeper query "Chi è Nono?"          # la ricerca dal terminale
python -m pytest
```

La pagina di chat in sviluppo (Node 24): `cd web && npm install && npm run dev` (porta 5173, `/api` inoltrato alla
8090); `npm run build` scrive `web/dist`, che il server poi serve su `/`.

Impostazioni principali (variabili d'ambiente): `VAULT_PATH`, `DISCLOSURE` (`progressive`, `full` o `surface`: quanta
lore nascosta può usare una risposta), `EMBED_URL` (`off` per le sole parole chiave), `EMBED_MODEL`,
`RATE_LIMIT_PER_MIN`, `TRUSTED_PROXIES`. L'elenco completo è in `AGENTS.md` (Run).

## Aggiornare le regole dell'Arbitro

L'Arbitro legge solo `rules_data/rules-pack.it.json`, generato da un backend avviato e salvato in git:

```
python -m lorekeeper rules-pack           # dal backend su QUORMA_BACKEND (predefinito http://localhost:8080)
python -m lorekeeper rules-pack --check   # il pacchetto in git è aggiornato?
```

## Deploy

Il servizio fa parte dello stack di produzione in `deploy/` alla radice del repository: Caddy lo serve sotto
`/assistant` (prefisso tolto, `/assistant/reindex` rifiutato), Ollama è sempre acceso per la ricerca semantica, e
`DISCLOSURE` e il limite di richieste sono in `deploy/.env` e `deploy/backend.prod.yml`. Parte con
`docker compose -f deploy/compose.yaml up -d --build`; vedi `deploy/README.md`.

Al primo avvio il sito resta giù finché Ollama non ha scaricato il modello (qualche minuto): si segue con
`docker logs -f quorma-ollama-pull-1`. Poi il modello resta nel suo volume.
