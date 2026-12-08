# QUORMA: backend e motore

La parte del team Software di QUORMA: il motore delle partite, il suo servizio HTTP, l'API del backend con PostgreSQL,
i dati di gioco, la documentazione del progetto e gli assistenti. Il frontend (`../Quorma`) parla con il backend solo
attraverso il contratto OpenAPI. Guida per chi modifica il codice e per gli agenti di programmazione: `AGENTS.md` (in
inglese), più quello di ogni cartella.

| Cartella | Che cos'è |
|---|---|
| `game-engine/` | Il simulatore deterministico delle partite, Java 25 puro |
| `engine-service/` | Il motore via HTTP (Spring Boot, porta 8081), chiamato solo dal backend |
| `backend/` | L'API (Spring Boot, PostgreSQL 16, JWT, porta 8080) |
| `data/` | Le regole come dati: abilità, sinergie, numeri di bilanciamento, set di carte, etichette |
| `docs/` | Regolamento (italiano e inglese), lore, glossario IT-EN, architettura, decisioni, problemi noti |
| `assistants/` | L'archivista della lore e l'Arbitro delle regole (Python, porta 8090); la chat dell'Arbitro è anche nella pagina Regole del sito |
| `tools/` | Script per il database e per il set base |

## Requisiti

- **Docker** con il plugin compose (Docker Desktop su Windows e macOS): basta per avviare tutto.
- **Python 3.9+**, facoltativo: `make validate`, il database demo e i dump (`python3` su Linux).
- Per compilare e testare fuori da Docker: **JDK 25** e **Maven 3.9**; per gli assistenti Python 3.11+ e Node 24.
- `make` è facoltativo: ogni comando si può anche scrivere a mano.

Il vault della lore deve stare accanto a questa cartella (`../QUORMA-vault`): gli assistenti lo montano.

## Avvio in locale

```
docker compose up --build             # postgres, motore, backend, assistenti
```

Al primo avvio il backend applica le migrazioni e carica il catalogo. Le impostazioni facoltative dello stack locale
sono in `env.example`: copialo in `.env` (ignorato da git) prima del primo avvio. Il **primo admin** lo crea il
backend stesso se nel `.env` (o nell'ambiente) ci sono `QUORMA_ADMIN_USERNAME`, `QUORMA_ADMIN_EMAIL` e
`QUORMA_ADMIN_PASSWORD` (le regole della registrazione) e il database non ha ancora un admin. Gli altri admin li crea
un admin con `POST /admin/admins`; ogni admin cambia la propria password con `PUT /me/password`, e a chi la dimentica
la reimposta un altro admin (`PUT /admin/admins/{id}/password`): conviene avere sempre almeno due admin.

- API su `http://localhost:8080`, Swagger UI su `http://localhost:8080/swagger-ui.html`, documento OpenAPI su
  `/api-docs`. La stessa documentazione è pubblicata su GitHub Pages a ogni merge su `main` che tocca backend, motore o dati:
  [Swagger UI](https://levagsea-project.github.io/Gruppo-2-Levagsea/) e
  [Redoc](https://levagsea-project.github.io/Gruppo-2-Levagsea/redoc.html).
- Il set base (`data/sets/`) viene caricato nel database vuoto al primo avvio del backend.
- La pagina di chat degli assistenti è su `http://127.0.0.1:8090`. Per la ricerca semantica si aggiunge Ollama:
  `docker compose --profile embeddings up --build` (scarica bge-m3, circa 1,2 GB, una volta sola).
- Per ripartire da un database vuoto: `docker compose down`, `docker volume rm quorma-backend-engine_quorma_postgres_data`,
  poi di nuovo `docker compose up`.
- Il server di sviluppo del frontend (`../Quorma`, `npm run dev`, porta 5173) è già ammesso dal CORS del backend.

### Il backend o il motore fuori da Docker

Per lavorarci dall'IDE o con Maven (JDK 25), con database e motore ancora da compose:

```
docker compose up -d postgres engine
mvn -pl backend -am package -DskipTests
java -jar backend/target/backend-*.jar
```

I valori predefiniti di `backend/src/main/resources/application.yml` puntano a `localhost:5432` (utente, password e
database `quorma`) e al motore su `localhost:8081`. Su un database nuovo, senza `CATALOGUE_BOOTSTRAP_PATH=data/sets` il
catalogo resta vuoto. Le impostazioni principali (variabili d'ambiente) sono `SPRING_DATASOURCE_URL`,
`SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`, `ENGINE_SERVICE_URL`, `JWT_SECRET` (almeno 32 byte),
`CORS_ALLOWED_ORIGINS`, `CATALOGUE_BOOTSTRAP_PATH`; il resto ha valori predefiniti che funzionano.

Il motore da solo: `mvn -pl engine-service -am package -DskipTests`, poi
`java -jar engine-service/target/engine-service-*.jar` (prova: `curl http://localhost:8081/engine/info`).

## Comandi

```
make validate         # controlla i file di dati: 0 errori prima di ogni commit che tocca data/
make engine-test      # test del motore (senza Docker)
make test             # tutti i test di tutti i moduli (i test di integrazione del backend vogliono Docker avviato)
make engine-version   # la versione del motore, cioè quella di pom.xml
make engine-image     # l'immagine del motore con quella versione come tag
make up               # docker compose up --build con l'immagine del motore etichettata con la sua versione
make db-dump          # dump SQL in db-export/
make db-restore FILE=db-export/quorma-....sql
```

Maven è multi-modulo da `pom.xml` (`game-engine`, `engine-service`, `backend`); un modulo solo è
`mvn -pl <modulo> -am test`.

## Deploy

Il `docker-compose.yml` di questa cartella è lo stack locale e di sviluppo. Produzione e database demo stanno in
`../deploy/`, i cui file includono questo e cambiano solo quello che serve in produzione (segreti, nessuna porta
pubblicata, Caddy davanti):

| Cosa | Comando, dalla radice del repository |
|---|---|
| Produzione | `docker compose -f deploy/compose.yaml up -d --build` (catalogo e primo admin al primo avvio) |
| Produzione sul database demo | `docker compose -f deploy/compose.demo.yaml up -d --build` |
| Database demo su un PC | `docker compose -f deploy/compose.local-demo.yaml up -d --build` |

Su un server esporta `ENGINE_VERSION` prima della build, altrimenti viene costruita una seconda immagine del motore.
Preparazione del server, aggiornamenti, backup e gotcha: `../deploy/README.md`.

Quando esiste il database vero, una modifica allo schema è sempre una nuova migrazione `V<n>__*.sql`, e motore e
`data/` restano fermi: le partite salvate si rigiocano solo sul motore e sulle regole che le hanno giocate.
