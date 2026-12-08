# QUORMA — Glossario ufficiale IT-EN e linee guida di localizzazione

LEVAGSEA · Versione 1.1 · 7 dicembre 2026 (1.0 del 6 dicembre 2026, più le parole chiave e le Evoluzioni della sezione 4)

Riferimento operativo condiviso per Software, Web e Digital Strategy. L'obiettivo è mantenere identiche le denominazioni nella build, sul sito, sulle carte e nei contenuti promozionali.

## 1. Fazioni, sottofazioni e semi

Le etichette inglesi riportate qui sono lo standard da adottare. I quattro semi vengono tradotti anche nell'interfaccia EN, in coerenza con il Reel 01 inglese; i simboli e gli identificativi tecnici restano invariati. I nomi propri delle correnti artificiali non si traducono.

| Categoria | Italiano | English |
| :---- | :---- | :---- |
| Fazione | Resistenza Umana | Human Resistance |
| Fazione | Potenze Artificiali | Artificial Powers |
| Sottofazione umana | Adattati | The Adapted |
| Sottofazione umana | Spezzasigilli | Sealbreakers |
| Sottofazione umana | Portanome | Namebearers |
| Sottofazione umana | Segnaterra | Landmarkers |
| Sottofazione AI | SEKTAC (Senzaeco) | SEKTAC (Echoless) |
| Sottofazione AI | MEROZYN (Franti) | MEROZYN (Fractured) |
| Sottofazione AI | EFFRIX (Malscritti) | EFFRIX (Miswritten) |
| Sottofazione AI | YLMOR (Incompiuti) | YLMOR (Unfinished) |
| Seme | Vincolo | Bond |
| Seme | Frattura | Fracture |
| Seme | Spira | Spiral |
| Seme | Vestigio | Vestige |

Nota: per le correnti artificiali usare il codice come nome principale (es. SEKTAC), con l'appellativo localizzato ove previsto dalla UI. Gli appellativi non sono sottofazioni aggiuntive.

## 2. Terminologia di gioco e comunicazione

Termini di riferimento per le etichette e i testi pubblici. Usare maiuscole coerenti con il contesto grafico; non modificare il logotipo QUORMA.

| Italiano | English |
| :---- | :---- |
| Gioco di carte digitale | Digital Card Game |
| Fazioni | Factions |
| Semi | Suits |
| Creature | Creatures |
| Magie | Spells |
| Equipaggiamenti | Equipment |
| Mazzo | Deck |
| La battaglia comincia nel tuo mazzo | The battle begins in your deck |

## 3. Carte: nomenclatura già impiegata nei contenuti

Corrispondenze recuperate dal lavoro sul Reel 01 EN; conservarle come riferimento per la futura localizzazione del catalogo. Non rappresentano la traduzione integrale di tutte le carte; verificare il titolo esatto nel catalogo prima dell'implementazione.

| Titolo italiano | Titolo inglese |
| :---- | :---- |
| Ines «Oltre la Sutura» | Ines, Beyond the Suture |
| Cortina, Voce di Soccorso | Cortina, Voice of Aid |
| «Zenit», Incisora del Cielo | Zenit, Sky Engraver |
| Routine della Pioggia Nera | Black Rain Routine |
| Riordino del verbale | Reordering the Minutes |
| Veglia senza fiamma | Flameless Vigil |
| Profilo in dotazione | Issued Identity Profile |
| Frammento di Vitrea | Shard of Vitrea |

I nomi e i testi inglesi di tutte le carte del set base sono in `data/sets/BASE.json` (`texts.en`).

## 4. Parole chiave ed Evoluzioni

Validate dal team il 7 dicembre 2026. Sono termini descrittivi, quindi si traducono (sezione 5). Nel gioco sono le etichette `game.keyword.*.name` e `game.evolution.*.name` di `data/labels/en.json`, e il regolamento inglese usa gli stessi nomi.

| Parola chiave | Keyword |
| :---- | :---- |
| Scudo | Shield |
| Traboccante | Overflowing |
| Insaziabile | Insatiable |
| Perforante | Piercing |
| Camaleonte | Chameleon |
| Letale | Lethal |
| Sostegno | Support |
| Provocazione | Taunt |
| Custode | Guardian |
| Rigenerante | Regenerating |
| Flessibile | Flexible |
| Primo Colpo | First Strike |
| Muro | Wall |
| Lascito di difesa | Defensive Legacy |
| Non riscrivibile | Unrewritable |
| Accumulo | Build-up |
| Eco storpiato | Twisted Echo |
| Scudo di comunità | Community Shield |
| Lascito di cura | Healing Legacy |
| Catena | Chain |
| Conformità | Conformity |
| Conta come | Counts As |
| Allontana | Push Back |
| Voce che regge | Steadying Voice |
| Confine | Border |
| Assimilazione | Assimilation |
| Ultimo gesto | Last Act |
| Indurimento | Hardening |
| Campi vuoti | Empty Fields |
| Isolamento | Isolation |
| Apri la strada | Clear the Way |
| Porta avanti | Carry On |
| Salita | Ascent |
| Slancio | Momentum |
| Guscio | Shell |

| Evoluzione | Evolution |
| :---- | :---- |
| Crescita | Growth |
| Trincea | Trench |
| Eredità | Inheritance |
| Vendetta | Vengeance |
| Temprato | Tempered |
| Intreccio | Interweave |
| Sopravvissuto | Survivor |
| Maturazione | Maturation |
| Mimetico | Mimic |
| Predatore | Predator |
| Sfondamento | Breakthrough |
| Furia | Fury |
| Sentinella | Sentinel |
| Capitano | Captain |
| Carnefice | Executioner |
| Risonanza | Resonance |
| Rinforzo | Reinforcement |

## 5. Regole di implementazione

Mantenere gli ID esistenti di fazioni, sottofazioni, semi e carte. Localizzare soltanto le etichette visualizzate, tramite dizionario IT/EN condiviso; non duplicare entità o modificare le relazioni di gameplay.

Preservare i nomi propri (QUORMA, codici artificiali, nomi personali e toponimi); tradurre gli appellativi descrittivi quando necessario. Evitare sinonimi concorrenti: Landmarkers, non Waymarkers; Bond, non Link.

Per il catalogo non ancora tradotto, validare insieme i nuovi titoli, flavour text e termini di lore prima di inserirli nel glossario. Eventuali modifiche future vanno concordate e aggiornate in questo documento.

## 6. Fonti di riferimento

[Lore & Concept v2.0](https://drive.google.com/file/d/1rp3rWYe-v1fqSOSjct2ee83nz-JA25ys/view) — denominazioni originali e significato narrativo.

[Regolamento v1.0-beta](https://drive.google.com/file/d/1ClURrobAzlYHdFZ6Cy3Gw27nqkISgnO1/view) — struttura delle fazioni, sottofazioni e semi.

[Catalogo ufficiale Carte](https://docs.google.com/spreadsheets/d/1XlIr4AW1vOT_OeZ6GC3MkFC9eXMztv5XtDhDe8pUG5w/edit) — titoli originali e classificazione.

[Reel 01 FINAL EN](https://drive.google.com/file/d/12VMrc8rmEuGrGZofvCNCEXM_m_Gb5XnN/view) — precedente localizzazione promozionale.

[QUORMA Trailer](https://drive.google.com/file/d/1Nm3VXNrQHuC7t2iIT8gr7BXLlyEYf9u6/view) — terminologia inglese e identità del marchio.

Stato: standard operativo concordato per fazioni, sottofazioni, semi, parole chiave ed Evoluzioni. Le corrispondenze ulteriori delle carte vanno verificate prima di estendere la localizzazione all'intero catalogo.
