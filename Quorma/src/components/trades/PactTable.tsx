import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { tx } from '../../lib/i18n'
import { prefersReducedMotion } from '../../lib/settings'
import type { OwnedCard } from '../../types/deck'
import CardFace from '../cards/CardFace'
import { useCardPeek } from './CardPeek'
import VincoloSigil from './VincoloSigil'

// Il tavolo del Patto di Vincolo: due metà affacciate (a sinistra ciò che è tuo, a destra ciò che è dell'amico),
// unite da un filo con al centro il simbolo del seme Vincolo. Lo stesso tavolo serve a comporre un patto, a leggerne
// uno ricevuto o offerto e a vederne uno concluso.
//
// La cerimonia (quando un patto si sigilla): le carte si girano sul dorso e scivolano verso il centro mentre il simbolo
// si disegna; un lampo, e le carte arrivano coperte dall'altra parte e si rivelano. Le ricevute che non avevi prendono
// il nastro «Nuova nella collezione». Meno di 2 secondi, si salta con un tocco; con il movimento ridotto non si muove
// niente e il tavolo mostra subito il risultato.

/** Il marchio grande accanto al titolo: dice a colpo d'occhio che patto è sul tavolo. azione = tocca a te (braci). */
export type PactMark = { text: string; tone: 'azione' | 'attesa' | 'sigillato' | 'chiuso' | 'nuovo' }

/** Stato del patto, che decide il simbolo: aperto (in composizione), in attesa, sigillato, sciolto. */
export type PactState = 'vuoto' | 'aperto' | 'attesa' | 'sigillato' | 'sciolto'

/** Il patto che si sta sigillando, com'era prima: le carte che davo (sinistra) e quelle che ricevo (destra), con le
 *  etichette di allora. Dopo la cerimonia il tavolo mostra mine/theirs, cioè le carte già passate di mano. */
export type Ceremony = { key: string; given: OwnedCard[]; got: OwnedCard[]; before: [string, string] }
type Phase = 'chiusura' | 'rivelazione' | 'fatto'

const CLOSE_MS = 760 // carte sul dorso verso il centro, il simbolo si disegna
const REVEAL_MS = 1000 // lampo, le carte arrivano e si girano

type Side = { label: string; cards: OwnedCard[]; empty?: ReactNode; fresh?: Set<string> }

type Props = {
  state: PactState
  title: ReactNode
  mark?: PactMark
  status?: ReactNode
  /** sinistra */
  mine: Side
  /** destra */
  theirs: Side
  /** presente: si sta sigillando (o si è appena sigillato) questo patto */
  ceremony?: Ceremony | null
  /** patto appena offerto: il simbolo si traccia una volta, aperto */
  offered?: boolean
  /** sotto le due metà: le collezioni da cui scegliere (composizione) */
  children?: ReactNode
  /** composizione: il tavolo è una striscia compatta e il patto riempie lo spazio, con i pulsanti sempre in fondo */
  composing?: boolean
  actions?: ReactNode
  'aria-label'?: string
}

/**
 * Il tavolo del Patto di Vincolo: a sinistra le carte tue, a destra quelle dell'amico. Serve a comporre un patto, a leggerne uno ricevuto o offerto e a vederne uno concluso.
 */
export default function PactTable({ state, title, mark, status, mine, theirs, ceremony, offered, children, composing, actions, ...rest }: Props) {
  const [phase, setPhase] = useState<Phase>('fatto')
  const peek = useCardPeek() // carta grande al passaggio del mouse o con la pressione lunga

  // Una cerimonia nuova riparte da capo; con il movimento ridotto si va dritti al risultato.
  useLayoutEffect(() => {
    if (!ceremony) return
    if (prefersReducedMotion()) return setPhase('fatto')
    setPhase('chiusura')
    const a = window.setTimeout(() => setPhase('rivelazione'), CLOSE_MS)
    const b = window.setTimeout(() => setPhase('fatto'), CLOSE_MS + REVEAL_MS)
    return () => {
      window.clearTimeout(a)
      window.clearTimeout(b)
    }
  }, [ceremony])

  const playing = !!ceremony && phase !== 'fatto'
  const skip = () => playing && setPhase('fatto')

  // Durante la chiusura le carte sono ancora al loro posto di partenza; poi sono passate dall'altra parte.
  const closing = !!ceremony && phase === 'chiusura'
  const left: Side = closing ? { label: ceremony.before[0], cards: ceremony.given } : mine
  const right: Side = closing ? { label: ceremony.before[1], cards: ceremony.got } : theirs
  const shownState: PactState = ceremony ? (phase === 'chiusura' ? 'attesa' : 'sigillato') : state

  return (
    <section
      className={`q-tela patto ${composing ? 'patto--componi' : ''}`}
      data-stato={shownState}
      data-fase={ceremony ? phase : undefined}
      data-offerto={offered || undefined}
      data-tono={mark?.tone}
      aria-label={rest['aria-label']}
      onClick={playing ? skip : undefined}
    >
      <div className="q-tela__in patto__in">
        <header className="patto__testa">
          {mark && <span className="patto__marchio" data-tono={ceremony && phase !== 'chiusura' ? 'sigillato' : mark.tone}>{ceremony && phase !== 'chiusura' ? tx('Sigillato') : mark.text}</span>}
          <h2 className="patto__titolo">{title}</h2>
          <div className="patto__stato" aria-live="polite">
            {ceremony && phase !== 'chiusura' ? <b className="patto__sigillato">{tx('Patto sigillato')}</b> : status}
          </div>
          {playing && (
            <button type="button" className="patto__salta" onClick={skip}>
              {tx('Salta')}
            </button>
          )}
        </header>

        <div className="patto__tavolo">
          <Half side={left} where="tu" peek={playing ? undefined : peek.bind} />
          <div className="patto__filo" aria-hidden="true">
            <span className="patto__corda patto__corda--sx" />
            <span className="patto__nodo">
              <span className="patto__lampo" />
              <VincoloSigil />
            </span>
            <span className="patto__corda patto__corda--dx" />
          </div>
          <Half side={right} where="lui" peek={playing ? undefined : peek.bind} />
        </div>

        {peek.layer}
        {children}
        {actions && <footer className="patto__azioni">{actions}</footer>}
      </div>
    </section>
  )
}

type Bind = ReturnType<typeof useCardPeek>['bind']

function Half({ side, where, peek }: { side: Side; where: 'tu' | 'lui'; peek?: Bind }) {
  return (
    <div className={`patto__meta patto__meta--${where}`}>
      <span className="patto__lato">{side.label}</span>
      {side.cards.length ? (
        <ul className="patto__carte">
          {side.cards.map((c, i) => (
            <PactCard key={c.instanceId} card={c} index={i} fresh={!!side.fresh?.has(c.cardId)} peek={peek} />
          ))}
        </ul>
      ) : (
        <div className="patto__vuoto">{side.empty ?? tx('Nessuna carta.')}</div>
      )}
    </div>
  )
}

/** Una carta sul tavolo: faccia e dorso, così la cerimonia può girarla. */
export function PactCard({ card, index, fresh, peek }: { card: OwnedCard; index: number; fresh?: boolean; peek?: Bind }) {
  return (
    // tabIndex: con la tastiera si arriva alla carta e compare la carta grande
    <li className="patto-carta" style={{ '--i': index } as CSSProperties} tabIndex={peek ? 0 : undefined} aria-label={card.name} {...peek?.(card)}>
      <span className="patto-carta__giro">
        <span className="patto-carta__faccia">
          <CardFace card={card} sizes="(max-width: 767px) 28vw, 112px" />
        </span>
        <span className="patto-carta__dorso" aria-hidden="true">
          <img src="/images/ui/logo-quorma.webp" alt="" draggable={false} />
        </span>
      </span>
      {fresh && <span className="patto-carta__nastro">{tx('Nuova nella collezione')}</span>}
      <small lang={card.textLocale}>{card.name}</small>
    </li>
  )
}
