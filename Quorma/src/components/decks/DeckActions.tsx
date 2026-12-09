import { useEffect, useRef, useState } from 'react'
import { tx } from '../../lib/i18n'
type Props = {
  onPlay: () => void
  onEdit: () => void
  onDuplicate: () => void
  onDelete: () => void
  /** sceglie la carta di copertina (DeckCoverPicker) */
  onCover: () => void
  canPlay: boolean
  canDelete: boolean
  editLabel: string
  duplicating: boolean
  /** un'altra azione sul mazzo è in corso */
  busy: boolean
  deleteHint?: string
  /** la domanda di conferma, con il nome del mazzo */
  deleteQuestion: string
}

const Star = () => (
  <svg className="q-stella" aria-hidden="true" viewBox="0 0 20 28">
    <path d="M10 0l2.2 11.6L20 14l-7.8 2.4L10 28l-2.2-11.6L0 14l7.8-2.4z" fill="#8FD6DB" />
  </svg>
)

/**
 * I pulsanti in fondo al pannello, come nel design: sigillo GIOCA (solo se il mazzo è usabile),
 * Modifica (argento, apre l'editor), poi Copertina, Duplica ed Elimina come semplici voci di testo.
 * Elimina chiede conferma qui, al posto delle due voci: non con confirm() del browser, che ha un altro aspetto e che
 * alcuni browser integrati respingono senza mostrarlo.
 */
export default function DeckActions({ onPlay, onEdit, onDuplicate, onDelete, onCover, canPlay, canDelete, editLabel, duplicating, busy, deleteHint, deleteQuestion }: Props) {
  const [asking, setAsking] = useState(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const del = useRef<HTMLButtonElement>(null)
  const wasAsking = useRef(false)
  // il fuoco va su «Annulla» quando compare la domanda, e torna su «Elimina» quando si annulla
  useEffect(() => {
    if (asking) cancel.current?.focus()
    else if (wasAsking.current) del.current?.focus()
    wasAsking.current = asking
  }, [asking])
  if (asking && !canDelete) setAsking(false) // cambiato mazzo o azione in corso: la domanda non vale più

  return (
    <div className="deck-actions">
      {canPlay && (
        <button type="button" className="q-btn q-btn--sigillo deck-actions__gioca" onClick={onPlay}>
          <span className="q-btn__in">
            <Star />
            {tx('Gioca')}
          </span>
          <span className="q-borchia q-borchia--w" aria-hidden="true" />
          <span className="q-borchia q-borchia--e" aria-hidden="true" />
        </button>
      )}
      <button type="button" className="q-btn q-btn--argento" onClick={onEdit}>
        <span className="q-btn__in">{editLabel}</span>
      </button>
      {asking ? (
        <div className="d-conferma" role="group" aria-labelledby="deck-elimina-domanda" onKeyDown={(e) => e.key === 'Escape' && setAsking(false)}>
          <p id="deck-elimina-domanda">{deleteQuestion}</p>
          <div className="d-azioni">
            <button ref={cancel} type="button" onClick={() => setAsking(false)}>{tx('Annulla')}</button>
            <button type="button" className="d-azioni__pericolo" onClick={() => { setAsking(false); onDelete() }}>{tx('Elimina')}</button>
          </div>
        </div>
      ) : (
        <div className="d-azioni">
          <button type="button" onClick={onCover} aria-haspopup="dialog">{tx('Copertina')}</button>
          <button type="button" onClick={onDuplicate} disabled={busy} aria-busy={duplicating}>
            {duplicating ? tx('Copia…') : tx('Duplica')}
          </button>
          <button ref={del} type="button" onClick={() => setAsking(true)} disabled={!canDelete} aria-describedby={deleteHint ? 'deck-elimina-motivo' : undefined}>
            {tx('Elimina')}
          </button>
        </div>
      )}
      {/* scritto per esteso: un title non si vede al tocco */}
      {deleteHint && <p id="deck-elimina-motivo" className="deck-actions__motivo">{deleteHint}</p>}
    </div>
  )
}
