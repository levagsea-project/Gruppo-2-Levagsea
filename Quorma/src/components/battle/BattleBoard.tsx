import { lazy, Suspense, useState, type CSSProperties } from 'react'
import { factions } from '../../data/factions'
import { baseDef, cardOn, fmt, type BattleGame, type Beat, type Board, type Float, type StoryPart } from '../../lib/battle'
import { otherSeat, type Seat } from '../../lib/series'
import CreatureCard from '../cards/CreatureCard'
import { tx } from '../../lib/i18n'

/** Le proprietà del campo di battaglia. */
export type Props = {
  game: BattleGame
  beat: Beat
  beatIndex: number
  /** il campo da mostrare ora: prima o dopo l'impatto */
  board: Board
  impacted: boolean
  names: { me: string; them: string }
  /** durata della battuta a schermo, già divisa per la velocità */
  duration: number
}

/** I numeri che salgono sopra una carta o una vita (danni, cure, bonus). */
export function Floats({ items }: { items: Float[] }) {
  return items.map((f, i) => (
    <span key={`${f.text}-${i}`} className={`bt-float bt-float--${f.tone}`} style={{ '--i': i } as CSSProperties}>
      {f.text}
    </span>
  ))
}

// Lo scudo: intero quando un danno viene ridotto o un attacco impedito, spezzato quando la creatura cade.
// La crepa divide la sagoma in due metà che si separano e cadono.
const SHIELD = 'M24 3 L44 10 V27 C44 40 35 49 24 53 C13 49 4 40 4 27 V10 Z'
const HALF_L = 'M24 3 L4 10 V27 C4 40 13 49 24 53 L21 39 L27 27 L20 16 Z'
const HALF_R = 'M24 3 L44 10 V27 C44 40 35 49 24 53 L21 39 L27 27 L20 16 Z'
/** I segni su una carta dopo l'impatto: lo scudo (danno ridotto) e lo scudo spezzato (creatura caduta). */
export function Marks({ beat, beatIndex, impacted, side, lane }: { beat: Beat; beatIndex: number; impacted: boolean; side: Seat; lane: number }) {
  if (!impacted) return null
  const here = (k: { side: Seat; lane: number }) => k.side === side && k.lane === lane
  const broken = beat.fallen.some(here)
  const guarded = !broken && beat.guards.some(here)
  if (!broken && !guarded) return null
  return (
    <span key={beatIndex} className={`bt-icona ${broken ? 'bt-icona--spezzato' : 'bt-icona--scudo'}`} aria-hidden="true">
      <svg viewBox="0 0 48 56">
        {broken ? (
          <>
            <path className="bt-icona__l" d={HALF_L} />
            <path className="bt-icona__r" d={HALF_R} />
          </>
        ) : (
          <>
            <path d={SHIELD} />
            <path className="bt-icona__dentro" d="M24 11 L37 15.5 V27 C37 36 31 42.5 24 45.5 C17 42.5 11 36 11 27 V15.5 Z" />
          </>
        )}
      </svg>
    </span>
  )
}

/** Una frase del racconto: i nomi hanno il colore del loro lato (petrolio io, brace l'avversario). */
export function Story({ parts, me }: { parts: StoryPart[]; me: Seat }) {
  return parts.map((p, i) => (p.side ? <b key={i} className={p.side === me ? 'bt-nome--mio' : 'bt-nome--suo'}>{p.text}</b> : <span key={i}>{p.text}</span>))
}

// Una riga di cinque corsie.
function Lanes({ game, beat, beatIndex, board, impacted, side }: Omit<Props, 'names'> & { side: Seat }) {
  const up = side === game.me // le mie carte colpiscono verso l'alto
  return (
    <div className="bt-corsie">
      {board[side].lanes.map((state, i) => {
        const lane = i + 1
        const card = state ? cardOn(game, side, state) : null
        const strike = beat.strikes.find((s) => s.from.side === side && s.from.lane === lane)
        const hit = impacted && beat.strikes.find((s) => s.to.side === side && s.to.lane === lane)
        const attacker = beat.kind === 'mani' && beat.attackers[side].includes(lane)
        const aimed = !impacted && beat.strikes.some((s) => s.to.side === side && s.to.lane === lane)
        const inFocus = beat.focus.some((k) => k.side === side && k.lane === lane)
        const floats: Float[] = impacted ? beat.floats.filter((f) => f.side === side && f.lane === lane) : []
        if (hit) floats.unshift({ side, lane, text: `−${fmt(hit.damage)}`, tone: 'danno' })
        const max = state ? Math.max(baseDef(game, side, state.card_id), state.def, 1) : 1
        const health = state ? Math.max(0, Math.min(100, (state.def / max) * 100)) : 0
        const cls = ['bt-carta']
        if (strike) cls.push('bt-carta--attacca')
        if (hit) cls.push('bt-carta--colpita')
        if (attacker) cls.push('bt-carta--pronta')
        if (aimed) cls.push('bt-carta--bersaglio')
        if (inFocus) cls.push('bt-carta--protagonista')
        if (inFocus && beat.kind === 'effetti') cls.push('bt-carta--effetto')
        if (state?.destroyed) cls.push('bt-carta--distrutta')
        const style = strike
          ? ({ '--dir': up ? -1 : 1, '--corsie': strike.to.lane - lane } as CSSProperties)
          : undefined
        return (
          <div key={lane} className="bt-slot">
            {state && card ? (
              <div key={state.card_id} className={cls.join(' ')} style={style} data-ritmo={beatIndex % 2}>
                <CreatureCard card={card} sizes="200px" />
                <span className="bt-salute" aria-hidden="true"><span style={{ width: `${health}%` }} /></span>
                <span className="bt-valori" aria-hidden="true">
                  <b>{fmt(state.atk)}</b>
                  <b>{fmt(Math.max(0, state.def))}</b>
                </span>
              </div>
            ) : (
              <span className="bt-vuoto" aria-hidden="true" />
            )}
            <Marks beat={beat} beatIndex={beatIndex} impacted={impacted} side={side} lane={lane} />
            {floats.length > 0 && <span key={beatIndex} className="bt-floats"><Floats items={floats} /></span>}
          </div>
        )
      })}
    </div>
  )
}

/** La targa di un giocatore: nome, fazione, vita, mano del turno, mazzo e scarti. */
export function Plate({ game, beat, beatIndex, board, impacted, side, name }: Omit<Props, 'names'> & { side: Seat; name: string }) {
  const p = board[side]
  const life = Math.max(0, p.life)
  const pct = Math.min(100, (life / game.startingLife) * 100)
  const low = life > 0 && pct <= 25
  const spill = impacted ? beat.strikes.filter((s) => s.to.side === side).reduce((sum, s) => sum + s.spill, 0) : 0
  const floats: Float[] = impacted ? beat.floats.filter((f) => f.side === side && f.lane === null) : []
  if (spill) floats.unshift({ side, lane: null, text: tx('−{0} Vita', fmt(spill)), tone: 'danno' })
  return (
    <div className={`bt-targa ${side === game.me ? 'bt-targa--mia' : ''}`}>
      <div className="bt-targa__chi">
        <strong>{name}</strong>
        <span>{factions[game.factions[side]].name}</span>
      </div>
      <div className={`bt-vita ${spill ? 'bt-vita--colpita' : ''} ${low ? 'bt-vita--bassa' : ''}`}>
        {/* key: a ogni colpo il numero trema di nuovo e la targa lampeggia */}
        <span key={spill ? `n${beatIndex}` : 'n'} className="bt-vita__num">{fmt(life)}</span>
        {spill > 0 && <span key={`l${beatIndex}`} className="bt-vita__lampo" aria-hidden="true" />}
        {/* la scia chiara resta indietro e poi raggiunge la barra: si vede quanto si è perso */}
        <span className="bt-vita__barra"><span className="bt-vita__scia" style={{ width: `${pct}%` }} /><span className="bt-vita__piena" style={{ width: `${pct}%` }} /></span>
        {floats.length > 0 && <span key={beatIndex} className="bt-floats bt-floats--vita"><Floats items={floats} /></span>}
      </div>
      <div className="bt-targa__mano">{beat.hands ? tx(beat.hands[side]) : ''}</div>
      <div className="bt-targa__pile">
        <span>{tx('Mazzo')}{' '}<b>{p.deck_count}</b></span>
        <span>{tx('Scarti')}{' '}<b>{p.discard_count}</b></span>
      </div>
    </div>
  )
}

/** L'asse del turno: turno e fase, poi la frase di ciò che sta accadendo con gli effetti particolari. */
export function Axis({ game, beat, beatIndex, style }: { game: BattleGame; beat: Beat; beatIndex: number; style?: CSSProperties }) {
  return (
    <div className="bt-asse" style={style}>
      <div className="bt-asse__riga">
        <span className="q-divisorio" aria-hidden="true" />
        <div className="bt-asse__testo">
          <span className="bt-rombo" aria-hidden="true" />
          <strong>{beat.turn ? tx('Turno {0}', beat.turn) : tx('Inizio')}</strong>
          <span className="bt-asse__fase">{beat.label}</span>
          <span className="bt-rombo" aria-hidden="true" />
        </div>
        <span className="q-divisorio" aria-hidden="true" />
      </div>
      <div key={beatIndex} className="bt-racconto">
        <p><Story parts={beat.story} me={game.me} /></p>
        {beat.tags.length > 0 && (
          <ul className="bt-tag" aria-label={tx('Effetti particolari')}>
            {beat.tags.map((tag) => <li key={tag}>{tag}</li>)}
          </ul>
        )}
      </div>
    </div>
  )
}

// Il campo 3D è in un pezzo a parte, con three.js: si scarica solo quando si apre una battaglia.
const Board3D = lazy(() => import('./Battle3D'))

function webglAvailable() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'))
  } catch {
    return false
  }
}

/** Il campo: la scena 3D se il dispositivo la regge, altrimenti (o se WebGL si perde) quello 2D. */
export default function BattleBoard(props: Props) {
  const [mode, setMode] = useState<'3d' | '2d'>(() => (webglAvailable() ? '3d' : '2d'))
  if (mode === '2d') return <Board2D {...props} />
  return (
    <Suspense fallback={<div className="bt-campo" />}>
      <Board3D {...props} onFail={() => setMode('2d')} />
    </Suspense>
  )
}

// Il campo 2D: avversario in alto, io in basso, con turno e fase sull'asse centrale.
function Board2D(props: Props) {
  const { game, beat, names } = props
  const them = otherSeat(game.me)
  // Un colpo che arriva alla vita scuote il campo; data-ritmo fa ripartire la scossa a ogni battuta.
  const lifeHit = props.impacted && beat.strikes.some((s) => s.spill > 0)
  return (
    <div className={`bt-campo ${beat.focus.length ? 'bt-campo--focus' : ''} ${lifeHit ? 'bt-campo--scossa' : ''}`} data-ritmo={props.beatIndex % 2}>
      <Plate {...props} side={them} name={names.them} />
      <Lanes {...props} side={them} />
      <Axis game={game} beat={beat} beatIndex={props.beatIndex} />
      <Lanes {...props} side={game.me} />
      <Plate {...props} side={game.me} name={names.me} />
    </div>
  )
}
