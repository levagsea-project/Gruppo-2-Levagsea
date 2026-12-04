# deploy/: QUORMA on one server

Shared by the backend and web teams: the files that run the whole product on one machine, with Caddy in front.
The services themselves are defined once, in `QUORMA-backend-engine/docker-compose.yml` (the local and development
stack); the entry files here include it and change only what production needs.

| File | What it is | Owned by |
|---|---|---|
| `compose.yaml` | Production: the backend's stack + `backend.prod.yml` + Caddy | both |
| `compose.demo.yaml` | Production on the demo database (`backend.demo.yml`) | both |
| `compose.local-demo.yaml` | The demo database on a PC, every port published, no Caddy | backend |
| `backend.prod.yml` | No published ports, secrets required, Swagger off, memory limits, Ollama always on, the assistants behind Caddy | backend |
| `backend.demo.yml` | The demo volume, loaded from `demo/*.sql` when it is new | backend |
| `caddy.yaml`, `Caddyfile` | Caddy: HTTPS, the routes, caching and headers | both |
| `caddy.Dockerfile` (+ `.dockerignore`) | The Caddy image with the frontend's production build inside (`VITE_API_URL=/api`) | web |
| `env.example` | Template of `deploy/.env`, the server's secrets (never in git) | both |
| `demo/` | The demo dump (`quorma-demo.sql`, git-ignored: password hashes) | backend |

Paths in `backend.*.yml` start from `QUORMA-backend-engine/` (the included project's folder); paths in `caddy.yaml`
start from here. Commands run from the repository root.

## Routes

| The browser calls | Goes to |
|---|---|
| `/api/*` | backend, prefix stripped (`/api/decks` → `/decks`) |
| `/assistant/*` | assistants' service, prefix stripped (`/assistant/api/tools` → `/api/tools`); `/assistant/reindex` is refused |
| anything else | the frontend's build: prerendered `/`, `/accedi`, `/registrati`, `__spa-fallback.html` for the app, static files |

## Production

1. Copy `env.example` to `deploy/.env` and fill it in (`DOMAIN`, `POSTGRES_PASSWORD`, `JWT_SECRET`, the first admin,
   `DISCLOSURE`). Compose refuses to start without the file or with a value missing.
2. `docker compose -f deploy/compose.yaml up -d --build`
3. First time only: `python3 QUORMA-backend-engine/tools/db/quorma_db.py -f deploy/compose.yaml init` (waits for the
   catalogue, creates the first admin). Dump: the same with `dump`; restore: `restore <file> --yes`.

A local test of the whole thing: `DOMAIN=localhost` in `deploy/.env` (Caddy signs its own certificate; the browser
warns once).

## Demo database

Players with packs and profiles, friends, an accepted and a pending trade, about twenty series, news and a contact
message, all made through the real API.

- Build it on a PC: `python QUORMA-backend-engine/tools/db/demo_seed.py` (needs `QUORMA_ADMIN_USERNAME`,
  `QUORMA_ADMIN_EMAIL`, `QUORMA_ADMIN_PASSWORD` and `QUORMA_DEMO_PASSWORD` in the environment or a `.env`). It resets
  the demo volume, seeds it and writes `demo/quorma-demo.sql`.
- On the server: copy that file into `deploy/demo/`, then `docker compose -f deploy/compose.demo.yaml up -d --build`.
- Back to the untouched demo: `python3 QUORMA-backend-engine/tools/db/quorma_db.py -f deploy/compose.demo.yaml init --reset`.
- Rebuild the dump after an engine or rule change: its matches replay only on the engine that played them.

All the stacks (local, production, demo) use the same container names: stop one before starting another. Their
database volumes stay apart.
