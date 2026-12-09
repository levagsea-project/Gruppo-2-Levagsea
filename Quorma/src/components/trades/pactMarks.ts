import { tx, txAll } from '../../lib/i18n'
import { tabOf, type Trade } from '../../lib/trades'
import type { PactMark, PactState } from './PactTable'

// Stato e marchio di un patto, uguali nel registro, nello Storico e sul tavolo.
const OUTCOME: Record<Trade['status'], string> = txAll({ PENDING: '', ACCEPTED: 'Sigillato', REJECTED: 'Rifiutato', CANCELLED: 'Ritirato' })

/** Lo stato di un patto: in attesa, sigillato o sciolto. */
export const stateOf = (t: Trade): PactState => (t.status === 'PENDING' ? 'attesa' : t.status === 'ACCEPTED' ? 'sigillato' : 'sciolto')

/** Il marchio di un patto (la parola e il tono), uguale nel registro, nello Storico e sul tavolo. */
export function markOf(t: Trade): PactMark {
  const tab = tabOf(t)
  if (tab === 'arrivo') return { text: tx('Da sigillare'), tone: 'azione' }
  if (tab === 'inviate') return { text: tx('In attesa'), tone: 'attesa' }
  return { text: OUTCOME[t.status], tone: t.status === 'ACCEPTED' ? 'sigillato' : 'chiuso' }
}
