// Lo stato dei mazzi di difesa per la Home: lo stesso su desktop (components/home/DefenseCard.tsx) e su telefono (MobileHome).
import type { LoadState } from '../hooks/useDecks'
import type { Deck, FactionId } from '../types/deck'
import { tx } from './i18n'

// L'ordine delle fazioni nella card.
const ORDER: FactionId[] = ['umani', 'artificiali']

/** Una riga dello stato della difesa: la fazione, il tono (a posto, manca, da aggiornare) e la frase da mostrare. */
export type DefenseRow = { faction: FactionId; tone: 'ok' | 'manca' | 'obsoleto'; text: string }

// Stato del mazzo di difesa di una fazione, dai mazzi del giocatore (GET /decks).
function rowFor(faction: FactionId, decks: Deck[]): DefenseRow {
  const defense = decks.find((d) => d.faction === faction && d.defense)
  if (!defense) return { faction, tone: 'manca', text: tx('Da scegliere') }
  if (defense.outdated) return { faction, tone: 'obsoleto', text: tx('{0} · obsoleto', defense.name) }
  // ha perso carte in uno scambio: stesso avviso di un mazzo obsoleto
  if (defense.cards < defense.maxCards) return { faction, tone: 'obsoleto', text: tx('{0} · incompleto', defense.name) }
  return { faction, tone: 'ok', text: defense.name }
}

/** Lo stato del mazzo di difesa per ogni fazione: la Home lo mostra uguale su desktop (card) e su telefono (sezione). */
export const defenseRows = (decks: Deck[]) => ORDER.map((f) => rowFor(f, decks))

/** Il riepilogo sopra le righe: «2 di 2 pronti», oppure lo stato della lettura. */
export const defenseMeta = (rows: DefenseRow[], state: LoadState) =>
  state === 'ready' ? tx('{0} di 2 pronti', rows.filter((r) => r.tone === 'ok').length) : state === 'loading' ? tx('Caricamento…') : tx('Non disponibile')

