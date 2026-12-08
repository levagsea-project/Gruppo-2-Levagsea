import { useCallback, useEffect, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { tx } from '../../lib/i18n'
import { uiZoom } from '../../lib/zoom'
import type { OwnedCard } from '../../types/deck'
import AbilityList from '../cards/AbilityList'
import CardFace from '../cards/CardFace'
import ZoomDialog from '../cards/ZoomDialog'

// Anteprima grande delle carte negli Scambi, dove le carte sono piccole per far stare tutto in una schermata.
// - Mouse: fermandosi su una carta, accanto compare la carta grande (non blocca nulla, sparisce uscendo).
// - Tastiera: lo stesso quando la carta prende il fuoco.
// - Tocco: la pressione lunga apre la carta ingrandita (ZoomDialog, come nell'editor e in Collezione), con il
//   pulsante per metterla sul tavolo o toglierla; il tocco breve resta quello di sempre.

const HOVER_MS = 320
const LONG_PRESS_MS = 450
const MOVE_TOLERANCE = 10
const PEEK_W = 260 // larghezza della carta grande accanto al puntatore

/** Il pulsante della finestra (solo per le carte delle collezioni): metti sul tavolo o togli. */
export type PeekAction = { on: boolean; locked?: string; onToggle: () => void }

type Floating = { card: OwnedCard; x: number; y: number }

/** actionFor: per le carte che si possono scegliere, il pulsante della finestra (letto a ogni disegno, così è sempre aggiornato). */
export function useCardPeek(actionFor?: (card: OwnedCard) => PeekAction | undefined) {
  const actions = useRef(actionFor)
  actions.current = actionFor
  const [floating, setFloating] = useState<Floating | null>(null)
  const [zoom, setZoom] = useState<OwnedCard | null>(null)
  const hover = useRef<number | null>(null)
  const press = useRef<number | null>(null)
  const origin = useRef({ x: 0, y: 0 })
  const zoomed = useRef(false) // la pressione lunga ha aperto la carta: il click che segue non deve sceglierla

  const clearHover = () => {
    if (hover.current !== null) window.clearTimeout(hover.current)
    hover.current = null
  }
  const clearPress = () => {
    if (press.current !== null) window.clearTimeout(press.current)
    press.current = null
  }
  useEffect(() => () => (clearHover(), clearPress()), [])
  // scorrendo una griglia la carta sotto il puntatore cambia: l'anteprima si chiude
  useEffect(() => {
    if (!floating) return
    const hide = () => setFloating(null)
    window.addEventListener('scroll', hide, true)
    return () => window.removeEventListener('scroll', hide, true)
  }, [floating])

  // La carta grande accanto all'elemento: a destra se c'è posto, altrimenti a sinistra; mai fuori dallo schermo.
  const place = (card: OwnedCard, el: Element) => {
    // tutto in pixel della pagina: sugli schermi grandi la pagina è ingrandita (lib/zoom.ts)
    const z = uiZoom()
    const b = el.getBoundingClientRect()
    const r = { left: b.left / z, right: b.right / z, top: b.top / z, height: b.height / z }
    const vw = window.innerWidth / z
    const vh = window.innerHeight / z
    const h = (PEEK_W * 7) / 5 + 44
    const right = r.right + 14 + PEEK_W <= vw - 8
    const x = right ? r.right + 14 : Math.max(8, r.left - 14 - PEEK_W)
    const y = Math.min(Math.max(8, r.top + r.height / 2 - h / 2), vh - h - 8)
    setFloating({ card, x, y })
  }

  const bind = useCallback((card: OwnedCard) => ({
    onPointerEnter: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType !== 'mouse') return
      const el = e.currentTarget
      clearHover()
      hover.current = window.setTimeout(() => place(card, el), HOVER_MS)
    },
    onPointerLeave: () => {
      clearHover()
      clearPress()
      setFloating(null)
    },
    onFocus: (e: FocusEvent<HTMLElement>) => {
      if (e.currentTarget.matches(':focus-visible')) place(card, e.currentTarget)
    },
    onBlur: () => setFloating(null),
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (e.pointerType === 'mouse') return setFloating(null) // col mouse il click sceglie: l'anteprima si fa da parte
      zoomed.current = false
      origin.current = { x: e.clientX, y: e.clientY }
      clearPress()
      press.current = window.setTimeout(() => {
        press.current = null
        zoomed.current = true
        navigator.vibrate?.(12)
        setZoom(card)
      }, LONG_PRESS_MS)
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      if (press.current !== null && Math.hypot(e.clientX - origin.current.x, e.clientY - origin.current.y) > MOVE_TOLERANCE) clearPress()
    },
    onPointerUp: clearPress,
    onPointerCancel: clearPress,
    // il menu del browser (Android) arriva dopo la pressione lunga: se la carta si è aperta, non serve
    onContextMenu: (e: MouseEvent<HTMLElement>) => (zoomed.current || press.current !== null) && e.preventDefault(),
  }), [])

  /** Da chiamare all'inizio del click: true se il click va ignorato perché la pressione lunga ha aperto la carta. */
  const swallow = useCallback(() => {
    if (!zoomed.current) return false
    zoomed.current = false
    return true
  }, [])

  // L'azione si rilegge a ogni disegno: dopo «Metti sul tavolo» diventa «Togli dal tavolo».
  const layer: ReactNode = (
    <>
      {floating &&
        createPortal(
          <div className="carta-anteprima" style={{ left: floating.x, top: floating.y, width: PEEK_W }} aria-hidden="true">
            <CardFace card={floating.card} sizes={`${PEEK_W}px`} />
            <b lang={floating.card.textLocale}>{floating.card.name}</b>
          </div>,
          document.body,
        )}
      {zoom && <PeekDialog card={zoom} action={actions.current?.(zoom)} onClose={() => setZoom(null)} />}
    </>
  )

  return { bind, swallow, layer }
}

function PeekDialog({ card, action, onClose }: { card: OwnedCard; action?: PeekAction; onClose: () => void }) {
  return (
    <ZoomDialog labelledBy="patto-zoom-nome" onClose={onClose}>
      <div className="e-zoom__carta">
        <CardFace card={card} sizes="(max-width: 767px) 80vw, 380px" />
      </div>
      <div className="e-zoom__info">
        <h2 id="patto-zoom-nome" lang={card.textLocale}>{card.name}</h2>
        <AbilityList card={card} />
        {card.flavour && <blockquote className="e-zoom__colore" lang={card.textLocale}>{card.flavour}</blockquote>}
        {action &&
          (action.locked ? (
            <p className="e-zoom__motivo">{action.locked}</p>
          ) : (
            <button
              type="button"
              className={`q-btn ${action.on ? 'q-btn--acciaio' : 'q-btn--argento'}`}
              onClick={action.onToggle}
            >
              <span className="q-btn__in">{action.on ? tx('Togli dal tavolo') : tx('Metti sul tavolo')}</span>
            </button>
          ))}
      </div>
    </ZoomDialog>
  )
}
