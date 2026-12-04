import { tx, txAll } from '../../lib/i18n'
import { tabOf, type Trade } from '../../lib/trades'
import type { PactMark, PactState } from './PactTable'

// Stato e marchio di un patto, uguali nel registro, nello Storico e sul tavolo.
const OUTCOME: Record<Trade['status'], string> = txAll({ PENDING: '', ACCEPTED: 'Sigillato', REJECTED: 'Rifiutato', CANCELLED: 'Ritirato' })

export const stateOf = (t: Trade): PactState => (t.status === 'PENDING' ? 'attesa' : t.status === 'ACCEPTED' ? 'sigillato' : 'sciolto')

export function markOf(t: Trade): PactMark {
  const tab = tabOf(t)
  if (tab === 'arrivo') return { text: tx('Da sigillare'), tone: 'azione' }
  if (tab === 'inviate') return { text: tx('In attesa'), tone: 'attesa' }
  return { text: OUTCOME[t.status], tone: t.status === 'ACCEPTED' ? 'sigillato' : 'chiuso' }
}
