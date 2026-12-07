
# Regolamento Base (v1.0-beta)

> **Stato: beta, non ancora rilasciato.** Il gioco è completo e giocabile. La versione 1.0 sarà la versione di rilascio: fino ad allora regole, dati e motore possono ancora cambiare. Dopo il rilascio ogni versione resterà immutabile (vedi 13). I numeri sono quelli in gioco: il bilanciamento può ancora cambiarli, e ogni cambiamento viene registrato.

## 0. Regole d'Oro

> **In breve:** durante la partita nessuno prende decisioni, il testo di una carta conta più del regolamento e i numeri si calcolano sempre nello stesso ordine.

0. **Nessuna decisione.** Durante la partita i giocatori non prendono decisioni. Il gioco è deterministico: con gli stessi mazzi e lo stesso seme casuale (seed) la partita si svolge sempre allo stesso modo.
1. **Prima la carta.** Se il testo di una carta contraddice il regolamento, vale il testo della carta.
2. **Ordine dei modificatori.** Quando più modificatori cambiano lo stesso numero, prima si applicano quelli additivi (come +600), poi quelli moltiplicativi (come ×1,1, calcolati in per-mille: vedi 13.1), infine il risultato si arrotonda per difetto all'intero. Un effetto che imposta un valore si applica dopo tutti i modificatori. Se più effetti impostano lo stesso valore, vale l'ultimo che si è verificato.

## 1. La partita in breve

> **In breve:** una pagina per capire come gira una partita. Le regole precise sono nelle sezioni che seguono.

1. **Obiettivo.** Vinci se porti la vita dell'avversario a 0 o meno, oppure se lo lasci senza creature in gioco (vedi 11).
2. **Il tavolo.** Ogni giocatore ha un mazzo di 32 carte e 5 corsie, una accanto all'altra. Ogni corsia ospita una creatura. Le magie e gli equipaggiamenti non occupano corsie: hanno effetto appena vengono pescati.
3. **Il turno.** I due giocatori giocano ogni turno insieme, in cinque fasi:
    1. **Valutazione**: le creature in gioco di ogni giocatore formano una mano di poker. La mano decide quali creature attaccano e quanto vale il danno che arriva al giocatore avversario.
    2. **Dichiarazione**: ogni creatura che attacca sceglie il bersaglio, di solito la creatura nella corsia di fronte.
    3. **Combattimento**: le creature colpiscono. Quando un colpo uccide il bersaglio, il danno in eccesso passa alla vita dell'avversario (lo spill), moltiplicato in base alla mano.
    4. **Rifornimento**: le creature distrutte lasciano il tavolo e le corsie vuote si riempiono pescando dal mazzo.
    5. **Fine del turno**: si controlla se qualcuno ha perso.
4. **Come leggere il regolamento.** Ogni sezione si apre con un riassunto «In breve»; valgono le regole numerate che lo seguono. Le parole del gioco sono spiegate nel Glossario (2). Gli esempi aiutano a capire, ma non aggiungono regole.

## 2. Glossario

> **In breve:** le parole che il regolamento usa con un significato preciso.

1. **Corsia**: uno dei 5 spazi di un giocatore, numerati da 1 a 5 da sinistra a destra. Ogni corsia contiene al massimo una creatura. Le corsie dei due giocatori sono una di fronte all'altra: la corsia 3 di un giocatore è opposta alla corsia 3 dell'altro.
2. **In gioco**: in una corsia di uno dei due giocatori. Se un effetto dice «tua» o «dell'avversario», conta solo quel giocatore.
3. **Adiacente**: due creature dello stesso giocatore sono adiacenti se i numeri delle loro corsie differiscono esattamente di 1. Le corsie 1 e 5 non sono adiacenti.
4. **Attaccante**: una creatura scelta dalla mano di poker per attaccare in questo turno (7.3). Una creatura non attaccante è ogni altra creatura dello stesso giocatore.
5. **ATK (Attacco)**: quanto colpisce una creatura. L'ATK base è quello stampato sulla carta; l'ATK attuale è l'ATK base con i modificatori in vigore (4.2); l'ATK effettivo è l'ATK attuale con il vantaggio di sottofazione (9.1).
6. **DEF (Difesa)**: la salute di una creatura. La DEF base è la DEF stampata sulla carta, più gli effetti che aumentano la DEF base. La DEF attuale è quella che resta dopo i danni subiti.
7. **Distrutta**: una creatura con DEF 0 o meno. Resta nella sua corsia, segnata come distrutta, fino al Rifornimento. Una creatura distrutta non attacca più, non può essere scelta come bersaglio e non dà né riceve effetti, a meno che un effetto non dica il contrario. Fanno eccezione i suoi effetti legati al colpo o all'effetto che la distrugge: «quando è distrutta», «quando subisce danni» (anche dal danno che la distrugge), «quando infligge danni» e «quando uccide» (anche se muore nello stesso scambio) si innescano comunque.
8. **Mano**: la mano di poker formata dalle creature in gioco di un giocatore durante la Valutazione (7).
9. **Spill (traboccamento)**: il danno in eccesso di un colpo che uccide, che passa alla vita del giocatore avversario dopo essere stato moltiplicato per il moltiplicatore della mano (9.6).
10. **Tier**: il livello di rarità di una creatura, che dipende dal suo rango (4.2).
11. **Parola chiave**: una regola con un nome, stampata sulla carta (per esempio Scudo o Letale).
12. **Evoluzione**: un effetto che una creatura di qualsiasi seme può avere. Dà alla creatura un effetto in più quando viene innescato (4.2).
13. **Pila**: l'elenco degli effetti innescati in attesa di risolversi (12).
14. **Giocatore A e giocatore B**: il giocatore A è quello che ha avviato la partita, il giocatore B è l'altro. Servono solo a decidere l'ordine quando tutto il resto è pari.

## 3. Fazioni, sottofazioni e semi

> **In breve:** due fazioni, ognuna con quattro sottofazioni. Ogni sottofazione è forte contro una sottofazione e debole contro un'altra. I quattro semi sono comuni alle due fazioni.

1. Ci sono due fazioni: la Resistenza Umana e le Potenze Artificiali. Ogni fazione ha il proprio insieme (pool) di carte.
2. Ogni fazione è divisa in quattro sottofazioni, e ogni creatura appartiene a una sottofazione:
    - Resistenza Umana: Adattati, Spezzasigilli, Portanome, Segnaterra.
    - Potenze Artificiali: SEKTAC (Senzaeco), MEROZYN (Franti), EFFRIX (Malscritti), YLMOR (Incompiuti).
3. Ogni creatura appartiene anche a un seme. I semi sono quattro e sono comuni alle due fazioni: Vincolo, Frattura, Spira e Vestigio. I semi contano per la mano di poker (7.1) e per le sinergie dei semi (7.4).
4. Ogni sottofazione è forte contro una sottofazione e debole contro un'altra; il vantaggio cambia l'ATK effettivo (9.1). Le relazioni sono reciproche: se A è forte contro B, B è debole contro A. Formano due cicli, in cui ogni sottofazione è forte contro la successiva:
    - Ciclo del Mondo: Spezzasigilli → SEKTAC → Segnaterra → YLMOR → di nuovo Spezzasigilli.
    - Ciclo dell'Identità: EFFRIX → Adattati → MEROZYN → Portanome → di nuovo EFFRIX.

| Sottofazione | Forte contro | Debole contro |
|---|---|---|
| Adattati | MEROZYN | EFFRIX |
| Spezzasigilli | SEKTAC | YLMOR |
| Portanome | EFFRIX | MEROZYN |
| Segnaterra | YLMOR | SEKTAC |
| SEKTAC | Segnaterra | Spezzasigilli |
| MEROZYN | Portanome | Adattati |
| EFFRIX | Adattati | Portanome |
| YLMOR | Spezzasigilli | Segnaterra |

## 4. Carte

> **In breve:** ci sono tre tipi di carte. Le creature stanno nelle corsie e combattono; le magie e gli equipaggiamenti hanno effetto appena vengono pescati.

### 4.1 Mazzo

1. Un mazzo ha esattamente 32 carte.
2. Tutte le carte di un mazzo vengono dal pool di una sola fazione, la fazione principale.
3. La fazione principale decide quante creature e quante magie ed equipaggiamenti contiene il mazzo:

| Fazione principale | Creature | Magie ed equipaggiamenti |
|---|---|---|
| Resistenza Umana | 20-23 | 9-12 |
| Potenze Artificiali | 24-27 | 5-8 |

4. Un mazzo non può avere due creature dello stesso rango e dello stesso seme: al massimo una creatura per ogni combinazione di rango e seme (per esempio, un solo 7 di Spira).
5. Un mazzo contiene al massimo una copia di ogni magia e di ogni equipaggiamento.

### 4.2 Creature

1. Una creatura ha questi attributi:
    - Nome
    - Fazione (Resistenza Umana o Potenze Artificiali)
    - Sottofazione
    - Rango: Asso, 2, 3, 4, 5, 6, 7, 8, 9, 10, Jack, Queen, King
    - Seme: Vincolo, Frattura, Spira o Vestigio
    - Attacco (ATK) e Difesa (DEF)
    - Abilità (se ne ha)
2. Il Tier (livello di rarità) di una creatura dipende dal suo rango:
    - Tier 1: dal 2 al 6
    - Tier 2: dal 7 al 10
    - Tier 3: Jack, Queen, King
    - Tier 4: Asso
    Il Tier non cambia le statistiche e non rende una carta più forte di per sé, ma le carte di Tier più alto hanno più peso sul gioco e hanno più spesso abilità.
3. L'ATK base non cambia mai. L'ATK attuale è l'ATK base più i modificatori in vigore, applicati nell'ordine della Regola d'Oro 2.
4. L'ATK attuale non scende mai sotto 0. Una creatura con ATK 0 attacca comunque, ma non infligge danni.
5. Quando una creatura subisce danni, la sua DEF scende della stessa quantità. I danni restano da un turno all'altro: la DEF non torna al valore pieno da sola.
6. Quando la DEF di una creatura arriva a 0 o meno, la creatura è distrutta. Resta nella sua corsia, segnata come distrutta, fino al Rifornimento, quando va negli scarti. Nel frattempo non può essere scelta come bersaglio, a meno che un effetto non lo permetta. Vale anche quando la DEF scende senza danni: un malus alla DEF, un bonus alla DEF che finisce o un bonus alla DEF che un effetto toglie (Confine, Conformità). Un bonus alla DEF tolto o finito non lascia mai la DEF «almeno a 1»: una creatura ferita tenuta in vita da un bonus temporaneo è distrutta quando il bonus finisce. Un effetto che salva da una distruzione (per esempio Custode) può impedirlo.
7. Una cura aumenta la DEF di una creatura della quantità indicata, ma mai oltre la sua DEF base. Una creatura distrutta non viene curata. Un effetto che aumenta la DEF base alza il massimo a cui si può arrivare con le cure, ma da solo non cura. Un effetto che aumenta la DEF senza essere una cura può portarla oltre la DEF base.
8. Una creatura può avere parole chiave. Una parola chiave è una regola con un nome stampata sulla carta.
9. Un'Evoluzione è un effetto che una creatura di qualsiasi seme può avere. Dà alla creatura un effetto in più quando viene innescata. Un'Evoluzione viene innescata quando la sua condizione di innesco è soddisfatta, oppure quando un effetto dice che viene innescata comunque.

### 4.3 Magie

1. Una magia ha questi attributi: Nome, Fazione (Resistenza Umana o Potenze Artificiali), Effetto.
2. Quando viene pescata durante il Rifornimento, una magia ha effetto subito; poi viene scartata e il giocatore pesca un'altra carta per la stessa corsia (10.5). Gli effetti che innesca vanno nella pila e si risolvono prima che venga pescata la carta successiva.
3. Una magia pescata durante la Preparazione non ha effetto (5.4).
4. Un effetto di una magia che dura nel tempo e riguarda un gruppo di creature (le tue creature, quelle avversarie, tutte le creature) riguarda le creature del gruppo nel momento in cui la magia ha effetto: una creatura che entra in gioco dopo, anche nello stesso Rifornimento, non lo riceve, e una creatura che lascia il gioco non lo riceve più. Allo stesso modo, un effetto che sceglie una creatura (per esempio quella di rango più alto) la sceglie quando la magia ha effetto, e la scelta non cambia. Fa eccezione «le creature che formano la combinazione della mano», che segue la mano di ogni turno.

### 4.4 Equipaggiamenti

1. Un equipaggiamento ha questi attributi: Nome, Fazione (Resistenza Umana o Potenze Artificiali), Effetto.
2. Quando viene pescato durante il Rifornimento, un equipaggiamento resta in sospeso e il giocatore pesca un'altra carta per la stessa corsia (10.6). Gli effetti che innesca vanno nella pila e si risolvono prima che venga pescata la carta successiva.
3. Un equipaggiamento in sospeso si applica alla prossima creatura pescata in quella fase di Rifornimento. Se la carta pescata dopo è un'altra magia o un altro equipaggiamento, l'effetto aspetta la creatura successiva. Se nessuna creatura arriva, l'equipaggiamento è perso (10.7).
4. Gli effetti degli equipaggiamenti si sommano a tutti gli altri modificatori. Se più equipaggiamenti in sospeso si applicano alla stessa creatura, si applicano tutti; se due impostano lo stesso valore, vale quello pescato per ultimo.
5. Un equipaggiamento pescato durante la Preparazione non ha effetto (5.4).

## 5. Preparazione

> **In breve:** si mescolano i mazzi e si riempiono le 5 corsie di creature. Le magie e gli equipaggiamenti pescati ora tornano nel mazzo.

1. Ogni mazzo viene mescolato.
2. Ogni giocatore inizia con 12 000 punti vita.
3. Ogni giocatore pesca dalla cima del proprio mazzo finché ognuna delle sue 5 corsie contiene una creatura.
4. Durante la Preparazione nelle corsie vanno solo le creature. Le magie e gli equipaggiamenti pescati vengono messi da parte senza effetto e, alla fine della Preparazione, rimescolati nel mazzo.

## 6. Struttura del Turno

> **In breve:** i due giocatori giocano ogni turno insieme, una fase alla volta.

1. I turni sono simultanei: i due giocatori svolgono ogni fase insieme. Le fasi, in ordine, sono:
    1. Valutazione (7)
    2. Dichiarazione (8)
    3. Combattimento (9): inizio del combattimento, Ciclo 1, Ciclo 2, fine del combattimento
    4. Rifornimento (10)
    5. Fine del turno (11)
2. La partita dura al massimo 50 turni (11.4).

## 7. Fase di Valutazione

> **In breve:** le creature in gioco di ogni giocatore formano una mano di poker. La mano decide quali creature attaccano e il moltiplicatore dello spill; il numero di creature dello stesso seme attiva le sinergie. Tutto resta fisso fino alla Valutazione del turno dopo.

### 7.1 La mano di poker

1. Le creature in gioco di ogni giocatore formano una mano di poker usando i loro ranghi e semi.
2. L'Asso conta come carta alta o bassa. La scala più bassa è A-2-3-4-5, la più alta è 10-J-Q-K-A (la Scala reale, se dello stesso seme). Le scale non girano: Q-K-A-2-3 non è una scala.
3. Un giocatore con meno di 5 creature usa la miglior mano che quelle creature possono formare. Scala, Colore, Full, Scala colore, Scala reale e Five of a kind richiedono 5 creature. La Carta alta è una mano valida. Un giocatore senza creature non ha mano: è la mano peggiore, non ha attaccanti e il suo moltiplicatore dello spill è 0.
4. Se le creature formano più mani, si usa la migliore in classifica (7.2).
5. Un Five of a kind è formato da cinque creature dello stesso rango. Poiché un mazzo ha una sola creatura per rango e seme, è possibile solo quando un effetto fa contare una creatura come un altro rango. Senza questi effetti, la miglior mano con lo stesso rango è il Poker.
6. Un effetto che fa contare una creatura come un altro rango (anche in più del suo) si usa solo se dà una mano migliore: altrimenti la creatura conta con il suo rango. Se l'effetto vale solo per certe mani, conta la mano che si ottiene usandolo.

### 7.2 Classifica e pareggi

1. La classifica delle mani di poker, dalla migliore alla peggiore:
    1. Five of a kind (5 creature dello stesso rango)
    2. Scala reale (10, J, Q, K e Asso dello stesso seme)
    3. Scala colore (5 creature di ranghi consecutivi, tutte dello stesso seme)
    4. Poker (4 creature dello stesso rango)
    5. Full (un Tris e una Coppia: 3 creature di un rango e 2 di un altro)
    6. Colore (5 creature dello stesso seme)
    7. Scala (5 creature di ranghi consecutivi, di semi qualsiasi)
    8. Tris (3 creature dello stesso rango)
    9. Quattro dello stesso seme (4 creature dello stesso seme)
    10. Doppia coppia (2 creature di un rango e 2 di un altro)
    11. Coppia (2 creature dello stesso rango)
    12. Carta alta (nessuna delle mani sopra: conta la creatura di rango più alto)
2. Due mani dello stesso tipo si confrontano con le regole del poker: prima i ranghi dei gruppi (per esempio il rango della coppia), poi i kicker (le altre creature) dal più alto al più basso. I ranghi dei gruppi si confrontano sempre prima dei kicker.
3. Nei confronti l'Asso conta come carta alta, tranne nella scala A-2-3-4-5, che ha il 5 come carta più alta. Una scala si confronta per la sua carta più alta.
4. Un Quattro dello stesso seme si confronta per i ranghi delle sue quattro creature, dal più alto al più basso, poi per il rango della quinta creatura (il kicker), se c'è. Un Five of a kind si confronta per il suo rango.
5. Se una mano ha meno creature dell'altra, ogni kicker mancante vale 0: un kicker di 5 batte una carta assente.
6. I semi e le corsie non rompono mai una parità tra mani.

### 7.3 Attaccanti e moltiplicatore

1. Ogni mano di poker decide quali creature attaccano (gli attaccanti) e il moltiplicatore del danno da spill (9.6):

| Mano | Attaccanti | Moltiplicatore |
|---|---|---|
| Carta alta | La creatura con il rango più alto (l'Asso conta come alto) | ×1,00 |
| Coppia | Le 2 creature della coppia | ×1,15 |
| Doppia coppia | Le 4 creature delle due coppie | ×1,34 |
| Quattro dello stesso seme | Le 3 creature del seme con il rango più alto (a parità di rango, quella nella corsia più bassa); la quarta e la quinta creatura non attaccano | ×1,28 |
| Tris | Le 3 creature del tris | ×1,50 |
| Scala | Tutte e 5 | ×1,60 |
| Colore | Tutte e 5 | ×1,70 |
| Full | Tutte e 5 | ×1,80 |
| Poker | Le 4 creature del poker | ×2,20 |
| Scala colore | Tutte e 5 | ×2,60 |
| Scala reale | Tutte e 5 | ×3,00 |
| Five of a kind | Tutte e 5 | ×3,50 |

2. La mano e il moltiplicatore restano fissi per tutto il turno. Una creatura distrutta durante il combattimento conta ancora come parte della mano fino alla Valutazione successiva.

### 7.4 Sinergie dei semi

1. Durante la Valutazione si contano le creature in gioco di ogni giocatore per seme. Un seme con 3, 4 o 5 creature in gioco dello stesso giocatore attiva una sinergia: i suoi effetti valgono per le creature di quel giocatore di quel seme, a meno che il testo non dica diversamente.
2. Le sinergie sono cumulative: con N creature di un seme in gioco, valgono tutti i livelli (Tier) da 3 fino a N.
3. Se un effetto dice «Sostituisce l'effetto del Tier X», l'effetto del Tier X smette di valere finché il Tier che lo sostituisce è attivo. Un Tier è attivo quando il numero di creature richiesto è raggiunto, anche se il suo effetto non è ancora stato usato.
4. Il conteggio dei semi resta fisso per tutto il turno, come la mano di poker: una creatura distrutta durante il combattimento conta ancora per il Tier fino alla Valutazione successiva. Le condizioni scritte dentro un effetto (adiacente, non attaccante e simili) invece si controllano nel momento in cui servono, e una creatura distrutta non le soddisfa più.
5. Gli effetti delle sinergie sono questi:

| Seme | Creature | Effetto |
|---|---|---|
| Vincolo | 3 | Ogni creatura Vincolo guadagna +600 ATK mentre è adiacente a un'altra creatura Vincolo. |
| Vincolo | 4 | Ogni creatura Vincolo concede +400 ATK a ogni attaccante adiacente, anche se è a sua volta un attaccante. |
| Vincolo | 5 | Ogni creatura Vincolo guadagna +1000 ATK. Le creature Vincolo sono sempre considerate adiacenti tra loro per gli effetti delle carte. |
| Frattura | 3 | Un attaccante Frattura guadagna +800 ATK quando attacca un bersaglio la cui DEF attuale è superiore all'ATK attuale dell'attaccante (senza questo bonus). Entrambi i valori vengono presi all'inizio del ciclo in cui si risolve l'attacco. |
| Frattura | 4 | Quando un attaccante Frattura uccide un bersaglio, il moltiplicatore della mano usato per il suo spill viene moltiplicato per 1,10 per quell'attacco, e il suo spill considera la DEF del bersaglio prima del colpo mortale come il 90% del suo valore. |
| Frattura | 5 | Quando un attaccante Frattura uccide un bersaglio, il moltiplicatore della mano usato per il suo spill viene moltiplicato per 1,2 per quell'attacco, e il suo spill considera la DEF del bersaglio prima del colpo mortale come il 70% del suo valore. L'ATK attuale delle creature Frattura non può essere ridotto dagli effetti. Sostituisce l'effetto del Tier 4. |
| Spira | 3 | Per ogni Evoluzione innescata su una tua creatura, ogni tua creatura Spira guadagna +350 ATK. |
| Spira | 4 | Ogni valore numerico degli effetti Evoluzione delle creature Spira viene moltiplicato per 1,3 prima di essere usato. |
| Spira | 5 | L'Evoluzione di ogni creatura Spira viene innescata anche se la sua condizione di innesco non è soddisfatta. |
| Vestigio | 3 | Quando una delle tue creature Vestigio viene distrutta, la creatura (di qualsiasi seme) che la sostituisce in quella corsia durante il Rifornimento guadagna +1000 ATK finché non uccide una creatura (9.9). |
| Vestigio | 4 | All'inizio di ogni Rifornimento, ognuna delle tue creature Vestigio cura 1400 DEF, fino alla sua DEF base. Le creature distrutte non vengono curate. |
| Vestigio | 5 | Quando una delle tue creature Vestigio sta per essere distrutta, non viene distrutta e torna alla DEF piena. Durante il Rifornimento, se la carta è ancora nella sua corsia, viene distrutta. L'effetto resta poi disattivato finché, dopo un Rifornimento, non hai di nuovo meno di 5 creature Vestigio in gioco. Sostituisce l'effetto del Tier 3. |

## 8. Fase di Dichiarazione

> **In breve:** ogni attaccante punta la creatura avversaria di fronte. Se di fronte non c'è nessuno, cerca verso destra e, dopo la corsia 5, riparte dalla 1.

1. Ogni attaccante dichiara un bersaglio: la creatura avversaria nella corsia opposta.
2. Se la corsia opposta è vuota (o la sua creatura non può essere bersaglio, per esempio perché è distrutta), l'attaccante controlla le corsie avversarie partendo dal numero della propria e salendo, in cerchio. Il bersaglio è la prima creatura avversaria non distrutta che trova.
> **Esempio.** Un attaccante nella corsia 4 controlla le corsie avversarie 4, 5, 1, 2, 3, in quest'ordine.
3. Se nessuna corsia avversaria contiene una creatura non distrutta, l'attaccante non ha un bersaglio: non attacca e non infligge danni al giocatore avversario.
4. I bersagli restano quelli dichiarati per tutto il combattimento. Se il bersaglio viene distrutto prima del colpo, l'attaccante non cambia bersaglio e non attacca (9.4).

## 9. Fase di Combattimento

> **In breve:** prima colpiscono tutte insieme le creature che hanno il bersaglio di fronte (Ciclo 1), poi le altre, una alla volta (Ciclo 2). Il danno di un colpo è l'ATK effettivo meno le riduzioni del bersaglio. Un colpo che uccide passa il danno in eccesso alla vita dell'avversario: lo spill.

1. L'ATK effettivo di un attaccante è il suo ATK attuale con il vantaggio di sottofazione verso il difensore (3.4):
    - Se l'attaccante è forte contro il difensore, l'ATK effettivo viene moltiplicato per 1,1.
    - Se l'attaccante è debole contro il difensore, l'ATK effettivo viene moltiplicato per 0,9.
    - Altrimenti l'ATK effettivo è uguale all'ATK attuale.
    L'ATK effettivo non è mai sotto 0: una creatura senza ATK non infligge danni e non cura il bersaglio.
2. Un attaccante infligge al difensore un danno pari al suo ATK effettivo, diminuito dalle riduzioni del danno del difensore (per esempio Scudo). La DEF del difensore scende della quantità di danno inflitto. Le riduzioni si applicano in quest'ordine:
    - prima quelle fisse, che tolgono un numero dal danno;
    - poi quelle in percentuale, che si moltiplicano tra loro e in tutto non tolgono mai più del 30% del danno;
    - infine il risultato si arrotonda per difetto.
3. All'inizio e alla fine del combattimento si risolvono gli effetti che si innescano in quei momenti.
4. **Ciclo 1.** Ogni attaccante il cui bersaglio è nella corsia opposta colpisce, tutti nello stesso momento. Prima dei colpi si risolvono tutti gli effetti «quando attacca» e «quando è attaccata» degli attacchi del ciclo, quindi il bonus che un attaccante dà a un'altra creatura vale già per tutti i colpi del ciclo, e nessun colpo vede gli effetti di un altro colpo. Ogni colpo si calcola dalla situazione all'inizio del ciclo, quindi una creatura distrutta in questo ciclo infligge comunque il suo colpo. In questo ciclo una creatura può essere attaccata una sola volta.
5. **Ciclo 2.** Poi attacca, uno alla volta, ogni attaccante che non ha ancora attaccato. Ogni attacco ha effetto subito: gli attacchi successivi trovano la DEF lasciata dai precedenti. L'ordine segue la corsia dell'attaccante, dalla più bassa alla più alta; nella stessa corsia attaccano prima le Potenze Artificiali, poi la Resistenza Umana, e con la stessa fazione prima il giocatore A. Un attaccante già distrutto, o il cui bersaglio è già distrutto, non attacca.
6. **Spill.** Se un colpo uccide il bersaglio, l'attaccante infligge danno da spill al giocatore avversario. Il danno da spill si calcola così: danno inflitto dal colpo mortale meno la DEF del bersaglio prima del colpo (minimo 0), moltiplicato per il moltiplicatore della mano e arrotondato per difetto. Il danno inflitto è l'ATK effettivo dopo le riduzioni del bersaglio (9.2). Le sinergie dei semi possono cambiare, per un attacco, la DEF usata e il moltiplicatore (7.4); i modificatori del moltiplicatore si moltiplicano tra loro.
> **Esempio.** Un attaccante con ATK effettivo 3000 colpisce un bersaglio senza riduzioni che ha 1800 di DEF. Il bersaglio è distrutto e avanzano 1200 danni. Con un moltiplicatore della mano ×2, lo spill toglie 2400 punti alla vita dell'avversario.
7. Se nel Ciclo 1 due creature si colpiscono e si uccidono a vicenda, nessuna delle due infligge spill. Nel Ciclo 2 lo spill è sempre normale.
8. Se un effetto reindirizza un attacco, l'attacco reindirizzato si risolve nello stesso ciclo dell'attacco originale. Nel Ciclo 1 si risolve dopo tutti i colpi simultanei, uno alla volta nell'ordine degli attacchi; nel Ciclo 2 si risolve quando si sarebbe risolto l'attacco originale.
9. **Uccisioni.** Una creatura uccide solo quando un suo colpo in combattimento distrugge una creatura avversaria. Solo allora si innescano i suoi effetti «quando uccide» e finiscono quelli che durano «fino a quando uccide» (per esempio il bonus della sinergia Vestigio 3). Una creatura distrutta da un effetto, anche se l'effetto è di una creatura, o un'alleata distrutta da un colpo, non è un'uccisione di nessuno.

## 10. Fase di Rifornimento

> **In breve:** le creature distrutte vanno negli scarti e ogni corsia vuota si riempie dal mazzo. Le magie pescate hanno effetto subito; gli equipaggiamenti aspettano la prossima creatura.

1. All'inizio del Rifornimento si risolvono per primi gli effetti che si innescano «all'inizio del Rifornimento», prima che le creature distrutte vengano scartate. Questi effetti non toccano le creature distrutte.
2. Tutte le creature distrutte vanno nella pila degli scarti del loro proprietario. Una creatura salvata dalla sinergia Vestigio 5 che è ancora nella sua corsia viene distrutta ora e va negli scarti.
3. Ogni giocatore pesca per le proprie corsie vuote, dalla corsia 1 alla 5. Pescano prima le Potenze Artificiali, per tutte le loro corsie, poi la Resistenza Umana; con la stessa fazione, prima il giocatore A.
4. Una creatura pescata viene messa nella corsia vuota.
5. Una magia pescata ha effetto subito e viene scartata; poi il giocatore pesca un'altra carta per la stessa corsia.
6. Un equipaggiamento pescato resta in sospeso fino alla prossima creatura pescata in questa fase, che lo riceve, e poi viene scartato; intanto il giocatore pesca un'altra carta per la stessa corsia.
7. Se il mazzo è vuoto, le corsie vuote restano vuote e il giocatore continua con meno creature. Un equipaggiamento in sospeso senza una creatura che lo riceva è perso.
8. Se un effetto uccide una creatura durante il Rifornimento, quella corsia viene riempita prima della fine della fase, sempre in ordine di corsia.
9. Alla fine del Rifornimento si controllano gli effetti che dipendono dal numero di creature in gioco dopo il Rifornimento (per esempio la riattivazione della sinergia Vestigio 5).

## 11. Fase di Fine Turno

> **In breve:** perde chi resta senza creature o con la vita a 0 o meno. Alla fine del turno 50 vince chi ha più vita.

1. Un giocatore che non ha creature in gioco (o le ha tutte distrutte) perde la partita.
2. Un giocatore con la vita a 0 o meno perde la partita. Durante il turno la vita può scendere sotto 0: la sconfitta si controlla solo ora.
3. Se entrambi i giocatori perdono nello stesso momento, la partita è un pareggio.
4. Alla fine del turno 50 vince il giocatore con più vita. In caso di parità vince il giocatore con la mano di poker migliore nell'ultima Valutazione (7.2). Se anche le mani sono pari, la partita è un pareggio.

## 12. Pila (Stack)

> **In breve:** gli effetti innescati aspettano in una pila e si risolvono dall'ultimo arrivato al primo. Nessuno risponde e nessuno sceglie: l'ordine è sempre fisso.

1. La pila è l'elenco degli effetti innescati in attesa di risolversi. Un effetto entra nella pila quando viene innescato.
2. La pila si risolve in ordine LIFO (Last-In-First-Out): l'ultimo effetto entrato è il primo a risolversi.
3. Se più effetti si innescano nello stesso momento, entrano nella pila in quest'ordine: prima quelli delle Potenze Artificiali, poi quelli della Resistenza Umana; per ogni giocatore in ordine di corsia, dalla 1 alla 5, e gli effetti del giocatore stesso (come le sinergie dei semi) dopo quelli delle sue creature. Gli effetti di una stessa creatura entrano nell'ordine in cui le sue abilità sono scritte (prima quelle della carta, poi quelle del suo equipaggiamento, poi quelle che le hanno dato altri effetti, poi le sinergie del suo seme), qualunque sia l'evento che li innesca. Se i due giocatori hanno la stessa fazione, viene prima il giocatore A, poi il giocatore B. Poiché la pila è LIFO, gli effetti della Resistenza Umana si risolvono per primi.
4. La pila si risolve quando non entrano più effetti: dopo tutti i colpi del Ciclo 1, dopo ogni attacco del Ciclo 2 e dopo ogni carta pescata o piazzata. Tutto quello che i colpi innescano (distruzioni, uccisioni, danni subiti e inflitti, spill, creature sopravvissute) entra in un'unica pila, nell'ordine del punto 3. Il gioco prosegue solo quando la pila è vuota. Non ci sono priorità né risposte: i giocatori non prendono decisioni.
5. Un effetto innescato mentre un altro si risolve entra in cima alla pila e si risolve subito dopo.
6. Se il bersaglio di un effetto è distrutto quando l'effetto si risolve, l'effetto non fa nulla.

## 13. Regole Tecniche

> **In breve:** i conti usano numeri interi arrotondati per difetto, l'unica cosa casuale è il mescolamento dei mazzi e ogni partita si può rivedere identica.

1. Tutti i calcoli usano numeri interi. I moltiplicatori sono espressi in per-mille (×1,1 = 1100 per-mille) e dopo ogni moltiplicazione il risultato si arrotonda per difetto.
2. L'unica parte casuale della partita è il mescolamento dei mazzi, all'inizio e alla fine della Preparazione, deciso dal seme casuale (seed) della partita. Con gli stessi mazzi e lo stesso seme la partita si svolge identica: per questo ogni partita può essere rivista (replay).
3. Ogni ordine di risoluzione del regolamento è fisso (in ordine di corsia, oppure simultaneo), mai casuale.
4. Una partita si rivede solo con la versione delle regole e dei dati con cui è stata giocata. Fino alla versione 1.0 regole e valori possono cambiare; dopo il rilascio una versione non cambia più, e ogni modifica che può cambiare l'esito di una partita crea una nuova versione.
