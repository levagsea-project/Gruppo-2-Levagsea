import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { Deck } from '../../types/deck'
import { autoCover, chosenCover, coverCandidates, setDeckCover, useDeckCards } from '../../lib/deckCover'
import CardFace from '../cards/CardFace'
import { tx } from '../../lib/i18n'

type Props = { deck: Deck; onClose: () => void }

/**
 * Scelta della copertina di un mazzo, dal pannello Mazzi: le carte del mazzo, una per tipo, e in testa «Automatica»
 * (la carta più forte, che cambia con il mazzo). Un tocco sceglie e chiude; Esc o un tocco fuori chiudono senza cambiare.
 */
export default function DeckCoverPicker({ deck, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  // chi ha aperto la finestra (il pulsante «Copertina»), letto una volta sola: alla seconda esecuzione dell'effetto
  // (React in sviluppo) il fuoco sarebbe già dentro la finestra
  const [opener] = useState(() => (typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null)))
  const list = useDeckCards(deck.id)
  const chosen = chosenCover(deck.id)
  const auto = list ? autoCover(list) : null

  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => opener?.focus?.() // chiusa la finestra, il fuoco torna su «Copertina»
  }, [opener])

  // tocco sullo sfondo = chiudi, solo se anche la pressione è cominciata sullo sfondo
  const downOnBackdrop = useRef(false)
  const onPointerDown = (e: PointerEvent<HTMLDialogElement>) => {
    downOnBackdrop.current = e.target === ref.current
  }
  const onBackdrop = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === ref.current && downOnBackdrop.current) onClose()
    downOnBackdrop.current = false
  }

  const pick = (cardId: string | null) => {
    setDeckCover(deck.id, cardId)
    onClose()
  }

  return (
    <dialog
      ref={ref}
      className="k-copertine"
      aria-labelledby="k-copertine-titolo"
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={onPointerDown}
      onClick={onBackdrop}
    >
      <div className="q-tela k-copertine__tela">
        <div className="q-tela__in">
          <header className="k-copertine__testa">
            <div>
              <h2 id="k-copertine-titolo">{tx('Copertina del mazzo')}</h2>
              <p>{tx('Scegli la carta da mostrare sulla scatola di «{0}». La scelta resta su questo dispositivo.', deck.name)}</p>
            </div>
            <button type="button" className="k-copertine__chiudi" aria-label={tx('Chiudi')} onClick={onClose}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </header>

          {!list ? (
            <p className="k-copertine__attesa">{tx('Carico le carte del mazzo…')}</p>
          ) : (
            <ul className="k-copertine__griglia">
              {auto && (
                <li>
                  <button type="button" className="k-copertina" aria-pressed={!chosen} onClick={() => pick(null)}>
                    <span className="k-copertina__carta"><CardFace card={auto} sizes="120px" /></span>
                    <span className="k-copertina__nome">{tx('Automatica')}</span>
                    <span className="k-copertina__nota">{tx('la carta più forte')}</span>
                  </button>
                </li>
              )}
              {coverCandidates(list).map((c) => (
                <li key={c.cardId}>
                  <button type="button" className="k-copertina" aria-pressed={chosen === c.cardId} onClick={() => pick(c.cardId)}>
                    <span className="k-copertina__carta"><CardFace card={c} sizes="120px" /></span>
                    <span className="k-copertina__nome" lang={c.textLocale}>{c.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </dialog>
  )
}
