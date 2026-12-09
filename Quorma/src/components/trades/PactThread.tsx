import { useState } from 'react'
import { tx } from '../../lib/i18n'
import { cardsIGet, cardsIGive, when, type Trade } from '../../lib/trades'
import { markOf } from './pactMarks'

const CONCLUDED_SHOWN = 3 // conclusi visibili prima di «Altri»

type Props = {
  name: string
  /** i patti con questo amico, già in ordine: da sigillare, in attesa, conclusi dal più recente */
  pacts: Trade[]
  /** il patto sul tavolo */
  current?: string
  /** sul tavolo c'è un patto nuovo da comporre */
  composing: boolean
  /** è ancora un amico: si possono offrire patti */
  canCompose: boolean
  /** il backend può avere patti più vecchi della prima pagina */
  morePages: boolean
  loadingOlder: boolean
  onNew: () => void
  onOpen: (t: Trade) => void
  onOlder: () => void
}

/**
 * Il filo dei patti con l'amico scelto, sopra il tavolo: «Nuovo patto», poi i patti aperti e i conclusi più recenti.
 * Ogni voce porta il suo marchio (da sigillare, in attesa, sigillato…) e si apre sul tavolo. I conclusi più vecchi
 * stanno dietro «Altri», così il filo resta corto.
 */
export default function PactThread({ name, pacts, current, composing, canCompose, morePages, loadingOlder, onNew, onOpen, onOlder }: Props) {
  const [all, setAll] = useState(false)
  const open = pacts.filter((t) => t.status === 'PENDING')
  const done = pacts.filter((t) => t.status !== 'PENDING')
  const shownDone = all ? done : done.slice(0, CONCLUDED_SHOWN)
  const hidden = done.length - shownDone.length

  return (
    <nav className="filo" aria-label={tx('Patti con {0}', name)}>
      <h2 className="filo__titolo">{tx('Patti con {0}', name)}</h2>
      <ul className="filo__voci">
        {canCompose && (
          <li>
            <button type="button" className="filo__voce filo__voce--nuovo" aria-current={composing || undefined} onClick={onNew}>
              <span className="filo__piu" aria-hidden="true" />
              <b>{tx('Nuovo patto')}</b>
            </button>
          </li>
        )}
        {open.map((t) => <Item key={t.id} trade={t} current={t.id === current} onOpen={onOpen} />)}
        {shownDone.length > 0 && <li className="filo__stacco" aria-hidden="true" />}
        {shownDone.map((t) => <Item key={t.id} trade={t} current={t.id === current} onOpen={onOpen} />)}
        {hidden > 0 && (
          <li>
            <button type="button" className="filo__voce filo__voce--altri" onClick={() => setAll(true)}>
              <b>{tx('Altri {0}', hidden)}</b>
              <small>{tx('conclusi')}</small>
            </button>
          </li>
        )}
        {all && morePages && (
          <li>
            <button type="button" className="filo__voce filo__voce--altri" disabled={loadingOlder} onClick={onOlder}>
              <b>{loadingOlder ? tx('Caricamento…') : tx('Più vecchi')}</b>
            </button>
          </li>
        )}
      </ul>
      {!open.length && !done.length && <p className="filo__vuoto">{tx('Nessun patto con {0}, finora.', name)}</p>}
    </nav>
  )
}

function Item({ trade: t, current, onOpen }: { trade: Trade; current: boolean; onOpen: (t: Trade) => void }) {
  const mark = markOf(t)
  return (
    <li>
      <button type="button" className="filo__voce" data-tono={mark.tone} aria-current={current || undefined} onClick={() => onOpen(t)}>
        <b className="filo__marchio">{mark.text}</b>
        <small>{tx('Dai {0} · Ricevi {1}', cardsIGive(t).length, cardsIGet(t).length)}</small>
        <small>{when(t.resolvedAt ?? t.createdAt)}</small>
      </button>
    </li>
  )
}
