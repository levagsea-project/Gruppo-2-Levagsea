import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { baseDef, fmt, type Float } from '../../lib/battle'
import { BattleStage, type StageLayout } from '../../lib/battle3d'
import { otherSeat, type Seat } from '../../lib/series'
import { prefersReducedMotion } from '../../lib/settings'
import { Axis, Floats, Marks, Plate, type Props } from './BattleBoard'

type Props3D = Props & { onFail: () => void }

// Sotto questa larghezza la cornice non si legge: ATK e DEF si scrivono sotto la carta, come nel campo 2D su telefono.
const SMALL_CARD = 120
const VALUES_H = 30 // lo spazio per quei due numeri
const TAGS_H = 24 // la riga degli effetti particolari sotto la frase, quando c'è

/**
 * Il campo 3D: la scena three.js sotto, le targhe, l'asse del turno e i numeri sopra, in HTML.
 * La scena dice dove cadono le corsie (layout); qui si mettono lì barra della salute, valori e numeri che salgono.
 */
export default function Battle3D(props: Props3D) {
  const { game, beat, beatIndex, board, impacted, names, duration, onFail } = props
  const campo = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const bottom = useRef<HTMLDivElement>(null)
  const axis = useRef<HTMLDivElement>(null)
  const stage = useRef<BattleStage | null>(null)
  const measure = useRef<() => void>(() => {})
  const small = useRef(false)
  const fail = useRef(onFail)
  const [layout, setLayout] = useState<StageLayout | null>(null)
  const [values, setValues] = useState(false)
  const them = otherSeat(game.me)

  useEffect(() => {
    fail.current = onFail
  }, [onFail])

  useEffect(() => {
    const el = campo.current
    const cv = canvas.current
    if (!el || !cv) return
    let st: BattleStage
    try {
      const css = getComputedStyle(el)
      st = new BattleStage(cv, {
        calm: prefersReducedMotion(),
        fonts: { display: css.getPropertyValue('--font-display').trim() || 'Cinzel, serif', sans: css.getPropertyValue('--font-sans').trim() || 'sans-serif' },
        onLayout: (l) => {
          setLayout(l)
          // carte strette: si fa posto ai valori sotto e si rimisura una volta
          const narrow = Math.min(...l.slots.A.map((r) => r.w), ...l.slots.B.map((r) => r.w)) < SMALL_CARD
          if (narrow !== small.current) {
            small.current = narrow
            setValues(narrow)
            queueMicrotask(() => measure.current())
          }
        },
        onLost: () => fail.current(),
      })
    } catch {
      fail.current()
      return
    }
    stage.current = st
    const axisH = (axis.current?.offsetHeight ?? 90) + TAGS_H
    measure.current = () => {
      const t = top.current
      const b = bottom.current
      if (!t || !b) return
      const extra = small.current ? VALUES_H : 0
      st.resize(el.clientWidth, el.clientHeight, {
        top: t.offsetTop + t.offsetHeight + 6,
        bottom: b.offsetTop - 6,
        gap: axisH + 14 + extra,
        below: extra,
      })
    }
    const ro = new ResizeObserver(() => measure.current())
    ro.observe(el)
    if (top.current) ro.observe(top.current)
    if (bottom.current) ro.observe(bottom.current)
    return () => {
      ro.disconnect()
      st.dispose()
      stage.current = null
    }
  }, [])

  useEffect(() => {
    stage.current?.setGame(game)
    measure.current()
  }, [game])

  useEffect(() => {
    stage.current?.show(beat, board, duration)
  }, [beat, board, duration])

  return (
    <div ref={campo} className={`bt-campo bt-campo--3d ${values ? 'bt-campo--valori' : ''}`}>
      <canvas ref={canvas} className="bt-scena" aria-hidden="true" />
      <div ref={top} className="bt-targa-3d"><Plate {...props} side={them} name={names.them} /></div>
      {layout && (
        <div className="bt-sovra" aria-hidden="true">
          {([them, game.me] as Seat[]).map((side) =>
            layout.slots[side].map((r, i) => {
              const lane = i + 1
              const state = board[side].lanes[i]
              const hit = impacted && beat.strikes.find((s) => s.to.side === side && s.to.lane === lane)
              const floats: Float[] = impacted ? beat.floats.filter((f) => f.side === side && f.lane === lane) : []
              if (hit) floats.unshift({ side, lane, text: `−${fmt(hit.damage)}`, tone: 'danno' })
              const max = state ? Math.max(baseDef(game, side, state.card_id), state.def, 1) : 1
              const health = state ? Math.max(0, Math.min(100, (state.def / max) * 100)) : 0
              const style = { left: r.x, top: r.y, width: r.w, height: r.h, '--carta-w': `${r.w}px` } as CSSProperties
              return (
                <div key={`${side}${lane}`} className="bt-slot3d" style={style}>
                  {state && !state.destroyed && <span className="bt-salute"><span style={{ width: `${health}%` }} /></span>}
                  {state && values && (
                    <span className="bt-valori bt-valori--3d">
                      <b>{fmt(state.atk)}</b>
                      <b>{fmt(Math.max(0, state.def))}</b>
                    </span>
                  )}
                  <Marks beat={beat} beatIndex={beatIndex} impacted={impacted} side={side} lane={lane} />
                  {floats.length > 0 && <span key={beatIndex} className="bt-floats"><Floats items={floats} /></span>}
                </div>
              )
            }),
          )}
        </div>
      )}
      {impacted &&
        ([them, game.me] as Seat[]).map((side) =>
          beat.strikes.some((s) => s.to.side === side && s.spill > 0) ? (
            <span key={`${side}${beatIndex}`} className={`bt-ferita ${side === them ? 'bt-ferita--alto' : 'bt-ferita--basso'}`} aria-hidden="true" />
          ) : null,
        )}
      <div ref={axis} className={`bt-asse-3d ${layout ? '' : 'bt-asse-3d--attesa'}`} style={{ top: layout?.axisY ?? '50%' }}>
        <Axis game={game} beat={beat} beatIndex={beatIndex} />
      </div>
      <div ref={bottom} className="bt-targa-3d"><Plate {...props} side={game.me} name={names.me} /></div>
    </div>
  )
}
