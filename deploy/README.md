# deploy/: QUORMA su un server

Condivisa dai team backend e web: i file che fanno girare tutto il prodotto su una macchina, con Caddy davanti. I
servizi sono definiti una volta sola, in `QUORMA-backend-engine/docker-compose.yml` (lo stack locale e di sviluppo); i
file qui lo includono e cambiano solo quello che serve in produzione.

| File | Che cos'è | Di chi è |
|---|---|---|
| `compose.yaml` | Produzione: lo stack del backend + `backend.prod.yml` + Caddy | entrambi |
| `compose.demo.yaml` | Produzione sul database demo (`backend.demo.yml`) | entrambi |
| `compose.local-demo.yaml` | Il database demo su un PC, tutte le porte pubblicate, niente Caddy | backend |
| `backend.prod.yml` | Nessuna porta pubblicata, segreti obbligatori, Swagger spento, limiti di memoria, Ollama sempre acceso, gli assistenti dietro Caddy | backend |
| `backend.demo.yml` | Il volume demo, caricato da `demo/*.sql` quando è nuovo | backend |
| `caddy.yaml`, `Caddyfile` | Caddy: HTTPS, le rotte, cache e header | entrambi |
| `caddy.Dockerfile` (+ `.dockerignore`) | L'immagine di Caddy con dentro la build di produzione del frontend (`VITE_API_URL=/api`) | web |
| `csp.mjs` | Scrive la Content-Security-Policy delle pagine del frontend mentre si costruisce l'immagine di Caddy | entrambi |
| `env.example` | Modello di `deploy/.env`, i segreti del server (mai in git) | entrambi |
| `engine.sh` | Accende, spegne e cancella i motori delle versioni precedenti, per i replay | backend |
| `redeploy.sh` | Aggiorna il server dopo un merge su `main` tenendo il database: i servizi cambiati, tutto lo stack (`--all`) o, dal timer, frontend e assistenti (`--auto`), con le immagini da GHCR | backend |
| `systemd/` | Il timer che lancia `redeploy.sh --auto` ogni due minuti | backend |
| `demo/` | Il dump demo (`quorma-demo.sql`, ignorato da git: hash delle password) | backend |

I percorsi in `backend.*.yml` partono da `QUORMA-backend-engine/` (la cartella del progetto incluso); quelli in
`caddy.yaml` partono da qui. I comandi si lanciano dalla radice del repository.

## Rotte

| Il browser chiama | Va a |
|---|---|
| `/api/*` | backend, prefisso tolto (`/api/decks` → `/decks`) |
| `/assistant/*` | il servizio degli assistenti, prefisso tolto (`/assistant/api/tools` → `/api/tools`); `/assistant/reindex` è rifiutato. La pagina della chat sa di stare sotto `/assistant` da `PUBLIC_PATH` e usa l'accesso del sito tramite `SITE_API` (`backend.prod.yml`) |
| tutto il resto | la build del frontend: `/`, `/accedi`, `/registrati`, `/termini`, `/privacy`, `/cookie` prerenderizzate, `__spa-fallback.html` per l'app, file statici |

## Produzione

1. Copia `env.example` in `deploy/.env` e compilalo (`DOMAIN`, `POSTGRES_PASSWORD`, `JWT_SECRET`, il primo admin,
   `DISCLOSURE`). Compose non parte se il file manca o se uno dei primi tre valori è vuoto.
2. `docker compose -f deploy/compose.yaml up -d --build`

Basta Docker: al primo avvio il backend carica il catalogo da `data/sets/` e crea il primo admin da
`QUORMA_ADMIN_USERNAME`, `QUORMA_ADMIN_EMAIL` e `QUORMA_ADMIN_PASSWORD` (le regole della registrazione). Quando esiste
un admin non fa più niente, quindi dopo il primo avvio la password si può togliere da `deploy/.env`. Gli altri admin
li crea un admin dal backoffice (`POST /admin/admins`); ognuno cambia la propria password con `PUT /me/password`, e
a chi la dimentica la reimposta un altro admin (`PUT /admin/admins/{id}/password`).

Per provare tutto in locale: `DOMAIN=localhost` in `deploy/.env` (Caddy firma da sé il certificato; il browser avvisa
una volta).

## Un server nuovo

Basta una macchina Linux con 8 GB di memoria (le due JVM, PostgreSQL e Ollama con bge-m3, circa 2,5 GB). Usiamo una
AWS EC2 `t4g.large` (ARM) con Ubuntu Server LTS e un disco da 30 GB; le immagini si costruiscono sulla macchina.

1. **Rete:** apri 80 e 443 (TCP, e UDP per HTTP/3) a tutti, SSH solo dal tuo indirizzo, nient'altro. Dai alla
   macchina un indirizzo pubblico fisso e punta il dominio su di esso (senza un dominio funziona
   `<ip-con-trattini>.sslip.io`, per esempio `51-21-228-182.sslip.io`).
2. **Sistema, swap e Docker** (lo swap serve per la prima build, che compila insieme le immagini Java, npm e Python):

   ```bash
   sudo apt update && sudo apt -y upgrade
   sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
   echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
   sudo install -m 0755 -d /etc/apt/keyrings
   sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
   sudo chmod a+r /etc/apt/keyrings/docker.asc
   echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list
   sudo apt update && sudo apt -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin git
   sudo usermod -aG docker ubuntu
   sudo reboot
   ```

   Facoltativo, consigliato: la rotazione dei log dei container in `/etc/docker/daemon.json`
   (`{"log-driver": "json-file", "log-opts": {"max-size": "10m", "max-file": "3"}}`), poi
   `sudo systemctl restart docker`.
3. **Clone e `deploy/.env`** (i segreti si generano sul server):

   ```bash
   git clone https://github.com/levagsea-project/Gruppo-2-Levagsea.git quorma && cd quorma
   cp deploy/env.example deploy/.env && chmod 600 deploy/.env
   sed -i "s|^DOMAIN=.*|DOMAIN=<il tuo dominio>|" deploy/.env
   sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 24)|" deploy/.env
   JWT=$(openssl rand -base64 48 | tr -d '\n'); sed -i "s|^JWT_SECRET=.*|JWT_SECRET=${JWT}|" deploy/.env; unset JWT
   sed -i '/^QUORMA_DEMO_PASSWORD=/d' deploy/.env
   nano deploy/.env                 # QUORMA_ADMIN_USERNAME, QUORMA_ADMIN_EMAIL, QUORMA_ADMIN_PASSWORD, DISCLOSURE
   grep -c change-me deploy/.env    # deve stampare 0
   ```

4. **Avvio**, in una sola sessione di shell (`ENGINE_VERSION` vive solo lì; senza, Compose costruisce una seconda
   immagine del motore con tag `dev` e sostituisce il motore in esecuzione):

   ```bash
   export ENGINE_VERSION=$(grep -m1 '<version>' QUORMA-backend-engine/pom.xml | sed 's:.*<version>\(.*\)</version>.*:\1:')
   docker compose -f deploy/compose.yaml up -d --build
   ```

   Il log del backend dice `first admin: <nome> created` (`docker compose -f deploy/compose.yaml logs backend`).
   Poi togli la password dell'admin da `deploy/.env` e ricrea il backend senza:
   `sed -i '/^QUORMA_ADMIN_PASSWORD=/d' deploy/.env && docker compose -f deploy/compose.yaml up -d backend`. Accedi
   e cambia subito la password dal sito.

   La prima volta il sito resta giù finché Ollama non ha scaricato il modello (qualche minuto: `lorekeeper` lo
   aspetta e `caddy` aspetta `lorekeeper`). Si segue con `docker logs -f quorma-ollama-pull-1`. Un `up` interrotto si
   può rilanciare senza problemi.
5. **Controllo:** `docker compose -f deploy/compose.yaml ps -a` (`ollama-pull-1` *Exited (0)*, gli altri *Up*), nel
   log di Caddy c'è `certificate obtained successfully`; dal browser registrati, accedi, apri un pacchetto, gioca una
   partita, fai una domanda agli assistenti; da fuori le porte 5432, 8080, 8081, 8090 e 11434 sono chiuse.

## Gestione

- **Aggiornare** con `deploy/redeploy.sh` (da `~/quorma`; `--dry-run` su ogni modo dice cosa farebbe e non tocca
  nulla). I cambi si contano dall'ultimo commit davvero messo in produzione (`deploy/.deployed`): una build fallita si
  rifà alla volta dopo. Il database si salva (dump) prima di ogni ricostruzione del backend; Caddy e `lorekeeper` non
  lo toccano. Dopo ogni deploy controlla il sito attraverso Caddy (`/`, `/api/news`, `/assistant/health` se gli
  assistenti sono cambiati).
- **Da dove vengono le immagini:** `backend`, `lorekeeper` e `caddy` le costruisce GitHub a ogni push su `main`
  (workflow `images.yml`, `ghcr.io/levagsea-project/quorma-<servizio>:sha-<commit>`), e lo script le scarica: sul server
  non si costruisce niente e il cambio dura pochi secondi. Se le immagini del commit non ci sono ancora, entro 20 minuti
  dal commit lo script aspetta la CI (`--auto` riprova da solo, a mano dice di rilanciare); dopo, o con `--build`, le
  costruisce sul server con lo stesso nome e tag (serve anche se i pacchetti su GHCR non sono leggibili). Il motore
  attuale si costruisce sempre sul server dalla sua versione, con il nome della sua immagine su GHCR. Dopo ogni deploy lo script scrive in `deploy/.env` `QUORMA_IMAGE_TAG`
  (il tag messo in produzione) ed `ENGINE_VERSION`: un comando `docker compose` dato a mano dopo usa le stesse immagini
  e il motore giusto, senza `export`. Su GHCR restano le ultime 20 versioni di ogni servizio (`images-cleanup.yml`, ogni
  lunedì e a mano dalla scheda Actions): per tornare più indietro si ricostruisce con `--build`. Le immagini del motore
  restano tutte.

  | Comando | Cosa fa |
  |---|---|
  | `bash deploy/redeploy.sh` | Aggiorna solo i servizi cambiati: `caddy` per il frontend, `backend`, `lorekeeper`; un cambio al vault riavvia `lorekeeper`. Si ferma se cambiano il motore, il pacchetto di regole o i file compose (allora `--all`) |
  | `bash deploy/redeploy.sh caddy` (o `backend`, `lorekeeper`, anche più d'uno) | Aggiorna questi servizi anche senza commit nuovi; rifiuta di lasciare fuori un servizio cambiato |
  | `bash deploy/redeploy.sh --all` | Tutto lo stack, al posto dei comandi a mano: dump, pull, immagini da GHCR, motore costruito dalla sua versione, `up -d`, controllo, pulizia. Se cambiano motore o regole, o i file compose (mostra il diff di `env.example`), chiede `yes` prima di toccare qualcosa |
  | `bash deploy/redeploy.sh --auto` | Per il timer: pubblica da solo i cambi del frontend e del codice degli assistenti (e quelli che non toccano servizi). Se è cambiato altro (backend, vault, motore, compose) aspetta un deploy a mano, senza saltarlo: un commit del frontend può dipendere da uno del backend arrivato prima. Il vault resta a mano perché il riavvio ricalcola gli embedding delle note cambiate, sulla CPU del server |
  | aggiungere `--build` (tranne a `--auto`) | Costruisce le immagini sul server invece di scaricarle |

- **Aggiornamento automatico (frontend e assistenti):** un timer di systemd lancia `redeploy.sh --auto` due minuti dopo la fine
  della corsa precedente (mai due insieme, neanche con una corsa a mano). Installazione, una volta (il checkout deve
  essere in `/home/ubuntu/quorma` e `git fetch` deve funzionare senza password, come con un clone HTTPS del
  repository pubblico):

  ```bash
  sudo cp deploy/systemd/quorma-redeploy.service deploy/systemd/quorma-redeploy.timer /etc/systemd/system/
  sudo systemctl daemon-reload && sudo systemctl enable --now quorma-redeploy.timer
  ```

  Cosa ha fatto: `journalctl -u quorma-redeploy -n 50`; quando gira la prossima: `systemctl list-timers quorma-redeploy`.
  Se una corsa automatica fallisce (build o controllo), scrive il motivo in `deploy/.auto-stopped` e le automatiche si
  fermano finché una corsa a mano non va a buon fine. Toglierlo: `sudo systemctl disable --now quorma-redeploy.timer`.
- **Il giorno dell'evento:** `touch deploy/.freeze` blocca ogni aggiornamento, automatico e a mano; `rm deploy/.freeze`
  li riapre.
- **Tornare indietro:** `git checkout <commit precedente>`, poi, con `QUORMA_IMAGE_TAG=sha-<commit precedente>`,
  `docker compose -f deploy/compose.yaml pull <servizi>` e `docker compose -f deploy/compose.yaml up -d --no-build
  --no-deps <servizi>` (lo script tiene sul disco le immagini del deploy attuale e del precedente, e alla fine stampa i
  comandi con il commit giusto). Poi `git switch main` prima del deploy successivo.
- **Aggiornare senza lo script** (se servisse): `git pull`, poi `docker compose -f deploy/compose.yaml up -d --build`
  (costruisce tutto sul server con il tag `local`; `ENGINE_VERSION` lo legge da `deploy/.env`, scritto dallo script, o
  dalla riga `export ENGINE_VERSION` di «Un server nuovo»), poi `docker builder prune -f && docker image prune -f`.
- **Mettere in pausa:** `bash deploy/engine.sh down-all` (i motori delle versioni precedenti, se ce ne sono accesi),
  poi `docker compose -f deploy/compose.yaml down` (tiene volumi e immagini), poi ferma la macchina.
  **Mai `down -v`**: cancella il database, il certificato HTTPS (Let's Encrypt limita i certificati nuovi) e il
  modello di Ollama.
- **Backup**, prima di ogni passo rischioso:
  - **Dump** sulla macchina, da `~/quorma` con lo stack acceso:
    `python3 QUORMA-backend-engine/tools/db/quorma_db.py -f deploy/compose.yaml dump` (pochi secondi; scrive
    `QUORMA-backend-engine/db-export/quorma-<data>-<ora>.sql`, ignorato da git). Protegge dagli errori sulla macchina
    (un volume cancellato, un aggiornamento andato male), non dalla perdita del disco.
  - **Snapshot del disco** dalla console (EC2 → Volumes → il volume dell'istanza → Actions → Create snapshot, tag
    `Project=quorma`), meglio con lo stack fermo (`down`) o la macchina spenta. Copre anche la perdita del disco o
    dell'istanza; costa pochi centesimi al mese (paga solo i blocchi usati).
  - **Ripristino:** `quorma_db.py -f deploy/compose.yaml restore <file> --yes` ferma il backend, carica il dump in una
    transazione e lo riavvia. **Per provarlo senza toccare la produzione**, caricalo nel database demo: con
    `compose.demo.yaml` acceso, `quorma_db.py -f deploy/compose.demo.yaml restore <file> --yes`, controlla gli utenti,
    poi riporta la demo com'era (`compose.demo.yaml down`, `docker volume rm quorma_quorma_demo_postgres_data`, `up -d`).
- **Password dell'admin dimenticata:** un altro admin gliene dà una nuova dal backoffice
  (`PUT /admin/admins/{id}/password`), e lui la cambia al primo accesso. Per questo, **subito dopo il primo avvio crea
  un secondo admin**: se l'unico admin dimentica la password, resta solo la via a mano sul database (una password
  provvisoria scritta con `crypt()` di pgcrypto nella riga di `users`, più `token_version + 1`).
- **Stato:** `docker stats --no-stream` per la memoria, `docker compose -f deploy/compose.yaml logs -f <servizio>`.

Da sapere:

- **Tutto fermo quando esiste il database vero:** una modifica allo schema è una nuova migrazione `V<n>__*.sql`, mai
  la modifica di una già applicata (Flyway non parte su nessun database esistente), e una modifica al motore o
  alle regole in `data/` è una nuova versione del motore: le partite salvate si rigiocano solo sul motore della loro
  versione, tenuto e acceso (sezione «Motori delle versioni precedenti»).
- `POSTGRES_PASSWORD` si usa solo quando il volume del database viene creato: cambiarla dopo non cambia niente.
- Compose si ferma se manca `deploy/.env` o se `DOMAIN`, `POSTGRES_PASSWORD` o `JWT_SECRET` sono vuoti. Un
  `deploy/.env` rimasto su un PC passa `JWT_SECRET` anche allo stack demo locale (almeno 32 byte).
- Gli assistenti rispondono con il livello di lore di `DISCLOSURE` (`full`, `progressive` o `surface`): con `full` e
  `progressive` la lore nascosta è leggibile da chiunque usi il sito.
- **Content-Security-Policy:** solo sulle pagine del frontend (la pagina degli assistenti sotto `/assistant` ha la
  sua). La scrive `csp.mjs` mentre si costruisce l'immagine di Caddy: gli script inline delle pagine (quelli di React
  Router) entrano con il loro hash, ricalcolato a ogni build, e i provider della chat sono quelli di `PROVIDER_HOSTS`
  in `QUORMA-backend-engine/assistants/lorekeeper/core/http.py`. Permette solo questo sito, Google Fonts e immagini
  `data:`: **un nuovo host esterno** (un CDN, un font, un'immagine, statistiche) va aggiunto in `csp.mjs`, altrimenti
  il browser lo blocca (errore nella console). Un nuovo provider della chat va solo in `PROVIDER_HOSTS`. Gli script
  inline nuovi non richiedono niente, basta ricostruire l'immagine (`up -d --build`).

## Motori delle versioni precedenti

Le partite nuove si giocano solo sul motore attuale (`engine`, quello dello stack). Il replay di una partita di
un'altra versione va al motore di quella versione, all'indirizzo `http://engine-<versione con i trattini>:8081`
(`engine-1-0-0-beta-1`): se è acceso il replay funziona, se no risponde 409 «versione precedente non attiva» (il sito lo
spiega al giocatore). Se il motore attuale è giù: 503 «motore non disponibile, riprova tra poco», per le partite nuove
e per i replay della versione attuale. Niente da configurare per versione e nessun riavvio del backend: basta accendere
o spegnere il motore. Regole complete: `QUORMA-backend-engine/docs/rules/VERSIONING.md`, sezione 5.

| Cosa | Comando (da `~/quorma`) | Interruzione |
|---|---|---|
| Accendere una versione | `bash deploy/engine.sh up 1.0.0-beta.1` (scarica l'immagine da GHCR se manca) | Nessuna. I suoi replay rispondono 409 per i ~6-15 s dell'avvio |
| Spegnerla | `bash deploy/engine.sh down 1.0.0-beta.1` | Nessuna. I suoi replay tornano al 409 |
| Liberare spazio | `bash deploy/engine.sh rm 1.0.0-beta.1` (spegne e cancella l'immagine) | Nessuna. Si riscarica alla prossima accensione |
| Vedere cosa c'è | `bash deploy/engine.sh list` (motori accesi e immagini su disco) | |
| Nuova versione del motore (rilascio) | Niente per i motori vecchi: il tag di ogni versione ha già pubblicato la sua immagine. Il nuovo motore attuale parte con `bash deploy/redeploy.sh --all` (chiede `yes`); per tenere rivedibili le partite della versione appena sostituita, `bash deploy/engine.sh up <quella versione>` | ~15 s senza partite nuove (503) mentre parte il motore nuovo, ~1 minuto senza API mentre riparte il backend |

- Lo script rifiuta la versione attuale (è il motore dello stack) e ciò che non è una versione. Il container si chiama
  `quorma-engine-<versione>`, ha 512 MB al massimo e riparte da solo dopo un riavvio della macchina; uno spento con
  `down` resta spento.
- Lo spazio costa poco: le immagini dei motori condividono i layer di Java, ogni versione in più aggiunge solo il suo
  jar. La memoria conta: ogni motore acceso usa 250-400 MB, quindi sul `t4g.large` uno o due vecchi alla volta.
- `redeploy.sh` e `docker compose` non toccano i motori delle versioni precedenti: né `up --build` né `down` li fermano
  né cancellano le loro immagini. Per fermarli tutti: `bash deploy/engine.sh down-all`.
- Un'immagine ha lo stesso nome costruita o scaricata: il motore è sempre `ghcr.io/levagsea-project/quorma-engine:<versione>`,
  gli altri servizi `ghcr.io/levagsea-project/quorma-<servizio>:sha-<commit>` anche con `--build`. Quando una versione
  del motore viene sostituita, la sua immagine è già sul disco con il nome che `engine.sh` cerca; su un server nuovo la
  scarica da GHCR.

## Database demo

Giocatori con pacchetti e profili, amici, uno scambio accettato e uno in attesa, una ventina di serie, notizie e un
messaggio di contatto, tutto creato attraverso la vera API.

- Si costruisce su un PC, con Python: `python QUORMA-backend-engine/tools/db/demo_seed.py` (servono `QUORMA_ADMIN_USERNAME`,
  `QUORMA_ADMIN_EMAIL`, `QUORMA_ADMIN_PASSWORD` e `QUORMA_DEMO_PASSWORD` nell'ambiente o in un `.env`). Azzera il
  volume demo, lo riempie e scrive `demo/quorma-demo.sql`.
- Sul server: copia quel file in `deploy/demo/`, poi `docker compose -f deploy/compose.demo.yaml up -d --build`.
- Per tornare alla demo intatta: `docker compose -f deploy/compose.demo.yaml down`,
  `docker volume rm quorma_quorma_demo_postgres_data`, poi di nuovo `up -d` (il volume nuovo ricarica il dump).
- Il dump va ricostruito dopo una modifica al motore o alle regole: le sue partite si rigiocano solo sul motore che le
  ha giocate.

Tutti gli stack (locale, produzione, demo) usano gli stessi nomi di container: fermane uno prima di avviarne un altro.
I loro volumi del database restano separati.
