# QUORMA-vault

La lore e le carte di QUORMA come vault di [Obsidian](https://obsidian.md): una nota per carta, una per ogni elemento
di canone, e i collegamenti fra loro. È il lavoro del team narrativo e la fonte dei nomi e dei testi di colore delle
carte.

## Aprirlo

1. Installa Obsidian (versione 1.9 o più recente: le viste `.base` usano Bases, un plugin interno).
2. «Apri cartella come vault» e scegli questa cartella.
3. Parti da **📚 Hub Lore QUORMA**: carte per fazione e per seme, magie ed equipaggiamenti, il registro del canone.

Non servono plugin della community. Lo stato personale di Obsidian (`.obsidian/workspace*.json`, la cache) e
`📁 Assets/` non vanno in git.

| Cartella o file | Contenuto |
|---|---|
| `Cards/` | Una nota per carta (creature; magie ed equipaggiamenti in `Cards/Magie ed Equipaggiamenti/`) |
| `Lore/` | Le note di lore; il canone in `Lore/Canone/` |
| `Trame/` | Le risposte di lavoro degli autori (riservate: gli assistenti non le leggono) |
| `Strumenti/` | Strumenti per gli autori |
| `📄 Template Carta.md` | Il modello di una carta e le convenzioni che gli assistenti leggono |
| `🃏 Carte.base`, `📋 Canone.base`, … | Le viste a tabella |

## Dove finisce quello che scrivi

Il vault non si esegue né si pubblica da solo, ma due parti del progetto lo leggono:

- **I testi delle carte.** Nome («titolo») e testo di colore delle carte del set base passano nel file del catalogo con
  `python tools/base-set/export_card_texts.py` (da `QUORMA-backend-engine/`), poi `make validate`. Il gioco li mostra
  dopo un nuovo caricamento del catalogo.
- **L'archivista** (`QUORMA-backend-engine/assistants/`) risponde alle domande sulla lore solo da qui. Lo stack
  locale (`docker compose up` in `QUORMA-backend-engine/`) e quello di produzione (`deploy/`) montano la cartella in
  sola lettura, quindi deve stare accanto a `QUORMA-backend-engine/`. Una nota modificata vale dopo il riavvio del
  servizio o un `POST /reindex`.

Quello che sta dentro i commenti `%% … %%` è per gli autori e l'archivista lo ignora; tutto il resto può arrivare
al browser dei giocatori. Le convenzioni complete sono in `📄 Template Carta.md` e in
`QUORMA-backend-engine/assistants/AGENTS.md`.
