# tools

Script per il database e per il set base, tutti facoltativi: lo stack parte con Docker da solo (catalogo e primo
admin li crea il backend al primo avvio, gli altri admin e le password dimenticate si gestiscono dal backoffice). Python 3.9+ con la sola libreria standard; funzionano su Windows (`python`) e su Linux (`python3`).
Si lanciano da `QUORMA-backend-engine/`, oppure dalla radice del repository con il percorso davanti.

## db/quorma_db.py: dump e ripristino

Lavora sul servizio `postgres` dello stack compose con `docker compose exec` (nessuna porta pubblicata, nessun psql
locale).

```
python tools/db/quorma_db.py dump                 # dump SQL in db-export/ (o --out <file>)
python tools/db/quorma_db.py restore FILE --yes   # ferma il backend, carica il dump in una transazione, lo riavvia
```

Gli stessi comandi esistono come `make db-dump` e `make db-restore FILE=...`. Un altro stack: `-f <file compose>`,
relativo a dove si lancia il comando; la produzione, dalla radice del repository:
`python3 QUORMA-backend-engine/tools/db/quorma_db.py -f deploy/compose.yaml dump`.

Senza Python il dump è
`docker compose exec -T postgres pg_dump -U quorma --clean --if-exists --no-owner quorma > backup.sql`.

## db/demo_seed.py: il database demo

Costruisce un database pieno di giocatori, pacchetti, amici, scambi, partite e notizie passando dalla vera API, e lo
scrive in `deploy/demo/quorma-demo.sql` (ignorato da git: contiene gli hash delle password).

```
python tools/db/demo_seed.py                 # servono QUORMA_ADMIN_USERNAME, QUORMA_ADMIN_EMAIL,
                                             # QUORMA_ADMIN_PASSWORD e QUORMA_DEMO_PASSWORD (nell'ambiente
                                             # o nel .env di QUORMA-backend-engine, modello: env.example)
python tools/db/demo_seed.py --keep-going    # segnala e salta un passo rifiutato invece di fermarsi
```

Gira sullo stack demo locale (`deploy/compose.local-demo.yaml`) con Docker avviato e nessun altro stack acceso:
cancella il volume demo, avvia lo stack (il backend crea l'admin della demo da `QUORMA_ADMIN_*`), lo riempie e fa il
dump. Non tocca mai il database normale. Sul server si copia il dump in `deploy/demo/` e si avvia
`docker compose -f deploy/compose.demo.yaml up -d --build` (dettagli in `deploy/README.md`). Va ricostruito dopo ogni
modifica al motore, alle regole o alle migrazioni.

## base-set/: il file di catalogo del set base

```
python tools/base-set/export_cards.py        # docs/cards/card-effects.json -> data/sets/BASE.json (carte, pacchetti)
python tools/base-set/export_card_texts.py   # nomi e testi di colore da ../QUORMA-vault -> texts.it di BASE.json
```

Si lanciano in quest'ordine dopo aver cambiato le carte o le loro note nel vault, poi `make validate`.
