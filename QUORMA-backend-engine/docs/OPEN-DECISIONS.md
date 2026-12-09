# Open design decisions

Balance and design questions still to settle, by simulation or by the team: the opposite of `DECISIONS.md`, which holds
the decisions taken. Read the related item before changing an ability, a synergy or a number in `data/`. When one is
settled, delete it here and add the decision to `DECISIONS.md` (and to `rules/CHANGELOG.md` if `data/` changes).

They are not in `data/balance.json` on purpose (`2026-12-09-balance-questions-out-of-the-rule-pack`): that file is in
the rule pack hash, so editing a note there would need a new engine version. The items are in Italian, as the designers
wrote them.

- Vestigio 3/4 e Vincolo 3/4/5 usano valori flat dal regolamento: valutare la conversione in percentuali dopo i test.
- Vincolo 4 (ogni Vincolo, anche attaccante, concede ATK a ogni attaccante adiacente): con Vincolo 3 e 5 attivi una fila piena può superare il tetto di potenza. Simulare la build un-seme.
- `tier_scaling.permille` (800/1000/1200/1500): un Asso con Scudo scalato supera il Tier 2 del 50%. Simulare le build un-seme e pair-heavy con Assi pieni di abilità open.
- I valori flat delle sinergie furono riscalati su un'ipotesi di scala (ATK circa 4000, DEF 1,5-2,5 volte l'ATK, vita 12000, circa 9 turni) prima che esistessero le carte: ricontrollarli sulle carte del set base.
- Traboccante si cumula con Frattura 4 e 5 (fattore 1200 x 1200 = 1440, con la DEF all'80% o al 50%). Simulare le build Frattura con Traboccante: se lo spill accorcia le partite sotto i 7 turni, abbassare il fattore di Traboccante invece di renderlo non cumulativo.
- Camaleonte (E55) non conta come altro seme per sinergie e condizioni C4/C11. Confermato dal vocabolario; verificare in simulazione se Camaleonte è troppo debole per le build un-seme.
- Provocazione + Muro può produrre stalli: simulare il tasso di turn limit.
- Eredità e Saccheggio usano vita flat (circa 5% della vita iniziale): verificare che non accorcino le partite sotto i 7 turni.
- Spira 4 e 5 dipendono dalle Evoluzioni sulle carte Spira: verificare con `pool_generation.evolution_slot_fill_pct`. Le 11 Evoluzioni open sono idonee a ogni rango, Asso compreso.
- Il limite è per rango: le abilità swingy (Letale, Doppio Colpo, Primo Colpo, Custode e le loro Evoluzioni) stanno sui ranghi A, J, Q, K, cioè fino a 16 carte per mazzo. In una simulazione semplificata Custode (Q, K, costo 15%) vale ancora circa +8 punti di vittoria in un mazzo di ranghi alti, dove tutte e 8 le carte sono in campo; con un solo rango (K) il valore scende a circa +2,5. Valutare se Custode va su un solo rango.
- Candidati a passare da capped a limited dopo i test: Flessibile (3,4) e Muro (2,3). Camaleonte, Primo Colpo, Letale e Doppio Colpo restano su un rango.
- Custode (Q,K) è limited perché ritarda soltanto la distruzione; ricontrollare se Vestigio 5 (stesso effetto) rende troppo frequente il salvataggio.
