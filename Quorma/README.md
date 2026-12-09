# QUORMA – frontend

Sito del gioco di carte collezionabili QUORMA: dark fantasy post-apocalittico, Resistenza Umana contro Potenze Artificiali.
React 19 + TypeScript, Vite e React Router (modalità framework).

Il sito ha due parti:

- **landing pubblica** (`/`): presentazione del gioco, pensata per la SEO. Durante la build diventa HTML statico.
- **area di gioco** (`/app`): l'app vera e propria, visibile solo dopo l'accesso.

## Requisiti

- **Node.js 22.22 o più recente** (richiesto da React Router)
- npm
- Docker serve **solo** per usare il backend vero. Senza Docker si lavora con l'[accesso demo](#accesso-senza-backend-modalità-demo).

## Avvio rapido

```bash
cd Quorma
npm install
cp .env.example .env      # su Windows: copy .env.example .env
npm run dev
```

Il sito è su http://localhost:5173.

## Accesso senza backend (modalità demo)

Senza Docker il backend non è raggiungibile, quindi accesso e registrazione non funzionerebbero.
Per lavorare comunque sull'area di gioco:

1. nel file `.env` imposta `VITE_AUTH_DEMO=true`
2. riavvia `npm run dev`
3. vai su http://localhost:5173/accedi e scrivi **qualsiasi nome e password**

La finestra mostra "Modalità demo attiva" e porta su `/app` senza chiamare il backend.

- Funziona **solo con `npm run dev`**: nella build di produzione la modalità demo non esiste.
- Per uscire cancella la sessione: dagli strumenti del browser (Application → Local Storage → `quorma.session`) oppure con `localStorage.clear()` nella console.
- Il token demo non vale per il backend: le future chiamate alle API protette risponderanno 401.

## Accesso con il backend vero (Docker)

Il backend è in `QUORMA-backend-engine` (non va modificato da qui). Per avviarlo:

```bash
cd QUORMA-backend-engine
docker compose up -d --build     # postgres + engine + backend sulla porta 8080 + lorekeeper (archivista e Arbitro) su 127.0.0.1:8090
```

Con `VITE_AUTH_DEMO=false` il frontend usa il backend:

- registrazione: `POST /auth/register` con `{ username, email, password }`
- accesso: `POST /auth/login` con `{ username, password }` (si accede con il **nome del giocatore**, non con l'email)
- regole: nome 3–32 caratteri (lettere, cifre, `_ . -`), password 8–72 caratteri

### Account di prova (database locale)

| Nome giocatore | Password | Email |
|---|---|---|
| `giocatore1` | `Quorma-832f480b-cd8e` | `giocatore1@quorma.test` |
| `giocatore2` | `Quorma-99ed8817-2fa9` | `giocatore2@quorma.test` |
| `admin` (backoffice) | `Quorma-044474dd-4d0a` | `admin@quorma.test` |
| `admin2` (backoffice) | `Quorma-fc8a4de7-87a4` | `admin2@quorma.test` |

- Valgono solo per il database Docker locale creato l'8 dicembre 2026: se il volume viene cancellato, vanno registrati di nuovo. Non usarli in produzione.
- Ogni account ha i due mazzi iniziali (64 carte) e può giocare subito. Per provare sfide e stanze usa il secondo account in una finestra in incognito.
- Partono con **200 crediti**, il prezzo di un pacchetto standard (bonus di registrazione `auth.registration-bonus`, di default 200).
- Tutte le 64 carte iniziali stanno nei mazzi di difesa, che non si scambiano: per provare gli Scambi apri prima un pacchetto.
- `giocatore1` e `giocatore2` sono già amici.
- `admin` lo crea il backend da `QUORMA-backend-engine/.env` (locale, non su git); `admin2` è stato creato dal backoffice. Si accede da `/backoffice/accedi` e non possono giocare.
- Altri account si creano da `/registrati`.

### Prefissi /api e /assistant

Il sito chiama il backend su `/api` e l'assistente su `/assistant`, sullo stesso indirizzo del sito: niente CORS da configurare.
In sviluppo il proxy di Vite (`vite.config.ts`) toglie il prefisso e inoltra (`/api/decks` → `BACKEND_URL/decks`,
`/assistant/api/tools` → `ASSISTANT_URL/api/tools`); in produzione fa lo stesso Caddy (`deploy/Caddyfile`). Un endpoint nuovo
del backend non chiede modifiche qui. `VITE_API_URL` punta a un backend su un altro indirizzo, chiamato direttamente dal browser:
allora l'origine del sito deve essere in `cors.allowed-origins` del backend.

## Comandi

| Comando | Cosa fa |
|---|---|
| `npm run dev` | server di sviluppo con ricaricamento automatico |
| `npm run build` | genera i tipi, controlla TypeScript e crea la build in `build/client` |
| `npm run preview` | serve la build appena creata, per provarla in locale |
| `npm run typecheck` | solo controllo dei tipi, senza build |
| `npm run lint` | oxlint |

## Variabili d'ambiente (`.env`)

| Variabile | Default | A cosa serve |
|---|---|---|
| `VITE_SITE_URL` | vuoto | indirizzo pubblico del sito, senza `/` finale. Quando c'è, la build aggiunge canonical, immagine per le anteprime social e `sitemap.xml` |
| `BACKEND_URL` | `http://localhost:8080` | dove il proxy di sviluppo manda `/api` (senza il prefisso) |
| `ASSISTANT_URL` | `http://localhost:8090` | dove il proxy di sviluppo manda `/assistant` |
| `VITE_API_URL` | `/api` | indirizzo del backend visto dal browser; si cambia solo per un backend su un altro dominio |
| `VITE_AUTH_DEMO` | `false` | `true` = accesso demo senza backend (solo `npm run dev`) |

Il file `.env` non va su git; `.env.example` sì.

## Pagine

| Indirizzo | File | Note |
|---|---|---|
| `/` | `src/routes/landing.tsx` | landing, indicizzata |
| `/accedi` | `src/routes/accedi.tsx` | landing con la finestra di accesso, `noindex` |
| `/registrati` | `src/routes/registrati.tsx` | landing con la finestra di registrazione, `noindex` |
| `/app/*` | `src/routes/app.tsx` | area di gioco; senza sessione rimanda a `/accedi` |
| `/backoffice/accedi` | `src/routes/backoffice-accedi.tsx` | accesso degli amministratori, `noindex`, non collegato dal sito |
| `/backoffice/*` | `src/routes/backoffice.tsx` | gestione del gioco, solo account `ADMIN` (vedi [Backoffice](#backoffice)) |

Gli indirizzi sono in `src/routes.ts`. L'area di gioco per ora cambia schermata con lo stato interno di `App.tsx`
(home, mazzi, nuovo mazzo): le singole schermate non hanno ancora un loro indirizzo.

## Backoffice

Su `/backoffice`, solo con il backend vero e un account `ADMIN` (la modalità demo non vale). Usa `/admin/catalogue/**` e `/v1/simulate`:
carte, testi, set, pacchetti, bozza con controllo e pubblicazione, importazione ed esportazione, simulazione di una partita.

Il primo amministratore lo crea il backend al primo avvio, da `QUORMA_ADMIN_USERNAME`, `QUORMA_ADMIN_EMAIL` e
`QUORMA_ADMIN_PASSWORD` nel file `.env` di `QUORMA-backend-engine` (modello in `env.example`; in produzione `deploy/.env`).
Vale solo per un database nuovo: su uno che esiste già si cancella il volume e si riavvia. Gli altri amministratori si creano
dal backoffice, sezione **Amministratori**, dove si cambia anche la propria password e si imposta una password nuova a un
altro amministratore che l'ha dimenticata. Un amministratore non può giocare.

L'accesso è separato da quello del gioco (`lib/adminAuth.ts`): stesso `POST /auth/login`, ma accetta solo account `ADMIN`, ha una sessione
propria che finisce chiudendo la scheda, e nello stesso browser si può restare dentro anche come giocatore. `/accedi` rifiuta gli `ADMIN`.

Codice: `components/backoffice/`, chiamate in `lib/admin.ts`, menu in `data/backoffice.ts`, stile in `styles/backoffice.css`, testi inglesi
in `data/enBackoffice.ts`. **Sezione nuova:** una voce in `SECTIONS` (`data/backoffice.ts`) e la sua pagina nello `switch` di `BackofficeApp.tsx`.

## Struttura

```
Quorma/
├─ public/images/
│  ├─ sfondi/          hero e banner delle fazioni (WebP)
│  ├─ ui/              logo e simboli dei semi
│  └─ og-image.jpg     immagine per le anteprime social (1200×630)
├─ src/
│  ├─ root.tsx         cornice HTML di tutte le pagine (head, font, errori)
│  ├─ routes.ts        elenco degli indirizzi
│  ├─ routes/          una route per pagina (meta SEO + componente)
│  ├─ components/
│  │  ├─ landing/      sezioni della landing e finestra di accesso
│  │  └─ …             componenti dell'area di gioco
│  ├─ data/landing.ts  TUTTI i testi della landing
│  ├─ lib/auth.ts      chiamate al backend, validazione, sessione, modalità demo
│  ├─ lib/site.ts      nome del sito e meta per SEO e social
│  └─ styles/landing/  stile della landing e componenti del design system
├─ react-router.config.ts   pagine pre-generate, robots.txt e sitemap.xml
└─ vite.config.ts           proxy verso il backend
```

### Documentazione del codice (JSDoc)

Ogni export di `src/` (funzioni, componenti, hook, tipi, costanti) ha un commento JSDoc `/** … */`, in italiano: è
quello che l'editor mostra passando sopra al nome. I campi dei tipi e delle props hanno il loro `/** … */` sopra il
campo. `@param` e `@returns` si aggiungono quando il nome e il tipo non bastano a capire che cosa passare o che cosa
torna. Chi aggiunge un export scrive anche il suo commento; i commenti `//` restano per le note dentro il codice.

## SEO

- Le pagine in `PUBLIC_PAGES` (`react-router.config.ts`) diventano HTML completo durante la build:
  i motori di ricerca leggono i testi senza eseguire JavaScript.
- Titolo, descrizione, Open Graph e Twitter di ogni pagina: export `meta` della route, con `pageMeta()` da `src/lib/site.ts`.
- La landing contiene i dati strutturati `VideoGame` (JSON-LD) in `LandingPage.tsx`.
- `robots.txt` viene generato dalla build: `/app` è escluso. `sitemap.xml` solo se `VITE_SITE_URL` è impostato.

**Aggiungere una pagina pubblica** (es. `/regole`):

1. crea `src/routes/regole.tsx` con `export const meta = () => pageMeta({ … })` e il componente
2. aggiungi `route('regole', 'routes/regole.tsx')` in `src/routes.ts`
3. aggiungi `'/regole'` a `PUBLIC_PAGES` in `react-router.config.ts`

**Testi della landing:** sono tutti in `src/data/landing.ts`. Le fonti sono il regolamento v1.0-beta e il dossier lore v2.0
in `QUORMA-backend-engine/docs`: nomi di fazioni e sottofazioni vanno scritti esattamente come lì
(SEKTAC, MEROZYN, EFFRIX, YLMOR, Adattati, Spezzasigilli, Portanome, Segnaterra).

## Immagini

- **Immagini del profilo:** la lista è `QUORMA-backend-engine/data/profile/avatars.json`, letta anche dal backend. Per aggiungerne
  una: il file `public/avatars/<codice>.webp`, il codice nella lista e le etichette `avatar.<codice>` in `data/labels/it.json` ed `en.json`.
- **Favicon:** `public/favicon.png` (64 px) e `public/apple-touch-icon.png` (180 px), ritagliate dalla Q del logo.

- Sono generate con ComfyUI (modello Z-Image) a partire da un workflow comune, per avere tutte lo stesso stile.
  Il workflow e la procedura sono in `tools/` e `CLAUDE.md`, che restano in locale e non sono su git.
- Formati: hero 1920×1088, banner 1536×640, carte 832×1216. Sul sito vanno in WebP (l'hero da 2,5 MB in PNG scende sotto i 100 KB).
- Niente testo dentro le immagini; ogni immagine ha un `alt` descrittivo in italiano.
- Il logo ufficiale (`public/images/ui/logo-quorma.png`) è fornito dal team: non va rigenerato.

## Stile

Colori, materiali e componenti (`q-tela`, `q-btn`, `q-borchia`…) vengono dal QUORMA Design System; la landing riprende il design
"Sito di presentazione" del canvas del progetto. Le classi del design system usate dalla landing sono copiate in
`src/styles/landing/quorma-ds.css`: se cambiano nel design system, vanno aggiornate lì.

## Pubblicazione

`npm run build` crea in `build/client` un sito statico, pubblicabile su qualsiasi hosting statico (es. GitHub Pages):

- `index.html`, `accedi/index.html`, `registrati/index.html`: pagine già pronte
- `__spa-fallback.html`: va servito per tutti gli altri indirizzi (es. `/app`). Su GitHub Pages copialo come `404.html`.

## Da fare

- Allenamento contro il computer e recupero password: il backend non ha ancora gli endpoint
- indirizzi propri per le schermate dell'area di gioco (`/app/mazzi`, …)
