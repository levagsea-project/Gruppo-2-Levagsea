import { useEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import '../../styles/editor.css' // .e-zoom
import { tx } from '../../lib/i18n'

type Props = { label?: string; labelledBy?: string; onClose: () => void; children: ReactNode }

/**
 * La finestra della carta ingrandita, per l'editor (CardZoom) e la Collezione.
 * Usa <dialog> del browser: blocca il resto, si chiude con Esc o toccando fuori, tiene il focus dentro.
 */
export default function ZoomDialog({ label, labelledBy, onClose, children }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    // chiusa la finestra, il focus torna da dove era partito (la carta o la sua lente)
    return () => opener?.focus?.()
  }, [])

  // Tocco sullo sfondo = chiudi, ma solo se anche la pressione è iniziata sullo sfondo: alzando il dito dopo
  // la pressione lunga che ha aperto la carta, il click arriva qui e non deve richiuderla subito.
  const downOnBackdrop = useRef(false)
  const onPointerDown = (e: PointerEvent<HTMLDialogElement>) => {
    downOnBackdrop.current = e.target === dialogRef.current
  }
  const onBackdrop = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current && downOnBackdrop.current) onClose()
    downOnBackdrop.current = false
  }

  return (
    <dialog
      ref={dialogRef}
      className="e-zoom"
      aria-label={label}
      aria-labelledby={labelledBy}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={onPointerDown}
      onClick={onBackdrop}
    >
      <button type="button" className="e-zoom__chiudi" aria-label={tx('Chiudi')} onClick={onClose}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
      {children}
    </dialog>
  )
}
