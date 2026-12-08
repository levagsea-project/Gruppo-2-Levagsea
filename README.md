# Levagsea: QUORMA

QUORMA è un gioco di carte collezionabili digitale e deterministico: dark fantasy post-apocalittico, Resistenza Umana
contro Potenze Artificiali. I giocatori costruiscono i mazzi e li mandano in partite che si giocano da sole: stessi
mazzi e stesso seed, stessa partita. Progetto ITS del Gruppo 2 LEVAGSEA.

## Team Levagsea (Gruppo 2)
Il team Levagsea è composto da:

SWD = Software Development, WMD = Web and Mobile Development, DSG = Digital Strategist.

| Nome | Team | GitHub |
|------|------|-------|
| Luca Daniel Iosipescu | SWD | [@lucaiosipescu-lab](https://github.com/lucaiosipescu-lab) |
| Angelo Jimenez | SWD | [@AngJim](https://github.com/AngJim) |
| Mattia Viada | SWD | [@MattiaV-ITS](https://github.com/MattiaV-ITS) |
| Marco Zhu | SWD | [@marcozhuits](https://github.com/marcozhuits) |
| Fabio Gentile | WMD | [@fabiogentile-gif](https://github.com/fabiogentile-gif) |
| Pietro Rondolino | WMD | [@pietrorondolino-ops](https://github.com/pietrorondolino-ops) |
| Zheng Wen Jie | WMD | [@ZhengWenJie1](https://github.com/ZhengWenJie1) |
| Matteo Muraca | DSG | [@matteowebstudio](https://github.com/matteowebstudio) |
| Ornella Picciau | DSG | [@ornellapicciau-spec](https://github.com/ornellapicciau-spec) |

## Cosa c'è nel repository

| Cartella | Che cos'è | Team |
|---|---|---|
| `QUORMA-backend-engine/` | Il motore di gioco, il suo servizio HTTP, l'API del backend, i dati di gioco, la documentazione e gli assistenti (l'archivista della lore e l'Arbitro delle regole) | SWD |
| `Quorma/` | Il sito e il frontend del gioco (React, Vite, React Router) | WMD |
| `deploy/` | La produzione: tutto il prodotto su un server, Docker Compose con Caddy davanti | SWD/WMD |
| `QUORMA-vault/` | La lore e le carte, come vault di Obsidian | SWD/WMD/DSG |
| `balance-changelog/` | La storia di ogni passaggio di bilanciamento | SWD |

Ogni cartella ha il suo `README.md`, in italiano, per chi vuole avviare il progetto. I dettagli per chi
modifica il codice sono nelle guide `AGENTS.md`, in inglese.

## Avvio in locale

Basta **Docker** (Docker Desktop su Windows e macOS). Java, Maven, Node e Python servono solo per lavorare su un modulo
fuori da Docker o per gli strumenti facoltativi (database demo, dump).

**Backend, motore, database e assistenti:**

```
cd QUORMA-backend-engine
docker compose up --build
```

Al primo avvio il backend carica il catalogo delle carte. Per avere anche un admin (il backoffice), prima del primo
avvio copia `QUORMA-backend-engine/env.example` in `QUORMA-backend-engine/.env` e scegli nome, email e password
(almeno 8 caratteri): il backend crea quell'admin se non ce n'è nessuno. Lo stesso file ha le altre impostazioni
facoltative dello stack locale. I giocatori si registrano dal sito.

| Servizio | Indirizzo |
|---|---|
| API del backend | `http://localhost:8080` (Swagger UI: `/swagger-ui.html`) |
| Motore | `http://localhost:8081` (lo chiama solo il backend) |
| PostgreSQL | `localhost:5432`, utente, password e database `quorma` |
| Assistenti (pagina di chat e MCP) | `http://127.0.0.1:8090` |

In locale gli assistenti cercano solo per parole chiave. Con `docker compose --profile embeddings up --build` parte
anche Ollama e usano pure la ricerca semantica (scarica una volta un modello di 1,2 GB). In produzione Ollama è sempre
acceso. `make up`, `make test` e gli altri comandi sono in `QUORMA-backend-engine/README.md`.

**Frontend** (Node 22.22 o più recente), in un secondo terminale:

```
cd Quorma
npm install
npm run dev                           # http://localhost:5173, usa il backend su localhost:8080
```

Il file `Quorma/.env` è facoltativo (i valori predefiniti puntano al backend locale); con `VITE_AUTH_DEMO=true` il
frontend funziona anche senza backend. Dettagli in `Quorma/README.md`.

**Tutto lo stack di produzione su un PC** (Caddy, la build del frontend, l'API sotto `/api`): copia
`deploy/env.example` in `deploy/.env`, imposta `DOMAIN=localhost`, poi dalla radice del repository
`docker compose -f deploy/compose.yaml up -d --build` e apri `https://localhost`.

Lo stack locale, quello di produzione e quello demo usano gli stessi nomi di container: fermane uno prima di avviarne
un altro.

## Deploy

La produzione è un solo server Linux (usiamo un'istanza AWS EC2 ARM con 8 GB di memoria e Ubuntu 26.04) con Docker Compose:
Caddy serve l'HTTPS, il frontend, il backend sotto `/api` e gli assistenti sotto `/assistant`. Sono aperte solo le
porte 80 e 443.  
In breve, dalla radice del repository sul server:

```bash
cp deploy/env.example deploy/.env      # compila DOMAIN, POSTGRES_PASSWORD, JWT_SECRET e il primo admin
export ENGINE_VERSION=$(grep -m1 '<version>' QUORMA-backend-engine/pom.xml | sed 's:.*<version>\(.*\)</version>.*:\1:')
docker compose -f deploy/compose.yaml up -d --build
```

Al primo avvio il backend carica il catalogo e crea il primo admin; gli altri admin li crea un admin dal backoffice.

Dopo il primo avvio gli aggiornamenti passano da `bash deploy/redeploy.sh`, che tiene il database e scarica (o costruisce)
solo i servizi cambiati; un timer di systemd pubblica da solo le modifiche del frontend e degli assistenti. Le immagini di
backend, assistenti e Caddy le costruisce GitHub a ogni merge su `main` (`ghcr.io/levagsea-project/…`), e ogni versione del
motore ha la sua, per rigiocare le partite che ha giocato. La preparazione del server, gli aggiornamenti, i backup, il
database demo e altri dettagli sono in `deploy/README.md`.

## Documentazione

- Regole del gioco: `QUORMA-backend-engine/docs/rules/` (il regolamento fa testo).
- Lore: `QUORMA-vault/` e `QUORMA-backend-engine/docs/lore/`.
- Contratto dell'API, pubblicato su GitHub Pages a ogni merge su `main` che tocca backend, motore o dati (workflow `api-docs`):
  [Swagger UI](https://levagsea-project.github.io/Gruppo-2-Levagsea/) e
  [Redoc](https://levagsea-project.github.io/Gruppo-2-Levagsea/redoc.html). In locale è su
  `http://localhost:8080/swagger-ui.html` (documento OpenAPI su `/api-docs`).
- Per chi contribuisce e per gli agenti di programmazione: i file `AGENTS.md` in `QUORMA-backend-engine/` e nelle sue
cartelle.

Tutti i file di testo usano fine riga LF (`.gitattributes`); i messaggi di commit sono in italiano.
