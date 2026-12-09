import { useEffect, useMemo, useRef, useState } from 'react'
import { locale, tx } from '../../lib/i18n'
import { onRadioKeyDown } from '../../lib/radioKeys'
import { TRADE_MAX_PER_SIDE, tradeError, type Friend, type Trade, type TradesApi } from '../../lib/trades'
import type { OwnedCard } from '../../types/deck'
import CardFace from '../cards/CardFace'
import { useCardPeek } from './CardPeek'
import PactTable from './PactTable'

/** Patto da comporre: amico e carte già scelte (instanceId). replaces = il patto ricevuto a cui si risponde. */
export type Draft = { friend: string; give: string[]; get: string[]; replaces?: string }

// tutte le copie, quelle che si possono scambiare e, se nessuna si può, perché: mazzo iniziale o mazzo di difesa
type Entry = { card: OwnedCard; ids: string[]; free: string[]; starter: boolean }
type Filter = 'doppioni' | 'tutte'
type Side = 'mie' | 'sue' // su telefono si vede una collezione alla volta

function group(cards: OwnedCard[], blocked: Set<string>): Entry[] {
  const byId = new Map<string, Entry>()
  for (const c of cards) {
    const e = byId.get(c.cardId) ?? { card: c, ids: [], free: [], starter: true }
    e.ids.push(c.instanceId)
    if (!c.starter && !blocked.has(c.instanceId)) e.free.push(c.instanceId)
    if (!c.starter) e.starter = false // basta una copia non iniziale perché il motivo sia la difesa
    byId.set(c.cardId, e)
  }
  return [...byId.values()].sort((a, b) => a.card.name.localeCompare(b.card.name, locale()))
}

const lockedReason = (e: Entry) => (e.starter ? tx('Carta del mazzo iniziale: non si può scambiare.') : tx('Nel mazzo di difesa: non si può scambiare.'))

type Props = {
  api: TradesApi
  friend: Friend
  mine: OwnedCard[]
  /** carte nei mazzi di difesa: non si possono dare (come quelle dei mazzi iniziali, card.starter) */
  defense: Set<string>
  draft: Draft
  onCancel: () => void
  onSent: (trade: Trade) => Promise<void>
}

/**
 * Comporre un patto sul tavolo: sotto le due metà le due collezioni, la tua e quella dell'amico. Una copia per carta:
 * toccare una carta la mette sul tavolo, toccarla di nuovo la toglie. Le carte dei mazzi iniziali e di difesa si vedono
 * ma non si possono offrire (il backend rifiuta le iniziali con 409 trade.card_starter).
 */
export default function PactComposer({ api, friend, mine, defense, draft, onCancel, onSent }: Props) {
  const [give, setGive] = useState<string[]>(draft.give)
  const [get, setGet] = useState<string[]>(draft.get)
  const [filter, setFilter] = useState<Filter>(draft.give.length ? 'tutte' : 'doppioni')
  const [theirs, setTheirs] = useState<OwnedCard[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [sending, setSending] = useState(false)
  const sendingNow = useRef(false) // blocco immediato: lo stato arriva dopo il disegno, e un doppio clic creerebbe due patti
  const [error, setError] = useState('')
  const [side, setSide] = useState<Side>('mie')
  const name = friend.displayName

  // Le carte scambiabili dell'amico (il backend toglie già quelle dei suoi mazzi iniziali e di difesa).
  useEffect(() => {
    let current = true
    setTheirs(null)
    setLoadError('')
    api
      .getFriendCollection(friend.username)
      .then((cards) => current && setTheirs(cards))
      .catch((err) => current && setLoadError(tradeError(err)))
    return () => {
      current = false
    }
  }, [api, friend.username])

  const myEntries = useMemo(() => group(mine, defense), [mine, defense])
  const shown = filter === 'tutte' ? myEntries : myEntries.filter((e) => e.ids.length > 1)
  const theirEntries = useMemo(() => group(theirs ?? [], new Set()), [theirs])
  const owned = useMemo(() => new Set(mine.map((c) => c.cardId)), [mine])
  // Un account nuovo ha solo le carte dei mazzi iniziali: niente da dare finché non apre un pacchetto.
  const nothingToGive = myEntries.every((e) => e.free.length === 0)

  const toggle = (list: string[], set: (v: string[]) => void, e: Entry) => {
    setError('')
    const chosen = e.ids.find((id) => list.includes(id))
    if (chosen) return set(list.filter((id) => id !== chosen))
    if (list.length >= TRADE_MAX_PER_SIDE) return setError(tx('Al massimo {0} carte per parte.', TRADE_MAX_PER_SIDE))
    if (e.free[0]) set([...list, e.free[0]])
  }

  // Anteprima grande: col mouse fermandosi sulla carta, col tocco con la pressione lunga (con «Metti sul tavolo»).
  const peek = useCardPeek((card) => {
    const mineSide = myEntries.some((e) => e.ids.includes(card.instanceId))
    const e = (mineSide ? myEntries : theirEntries).find((x) => x.ids.includes(card.instanceId))
    if (!e) return undefined
    const [list, set] = mineSide ? [give, setGive] : [get, setGet]
    return {
      on: e.ids.some((id) => list.includes(id)),
      locked: mineSide && e.free.length === 0 ? lockedReason(e) : undefined,
      onToggle: () => toggle(list, set, e),
    }
  })

  const pick = (ids: string[], from: OwnedCard[]) => ids.map((id) => from.find((c) => c.instanceId === id)).filter((c): c is OwnedCard => !!c)
  const ready = give.length > 0 && get.length > 0
  const send = async () => {
    if (!ready || sending || sendingNow.current) return
    sendingNow.current = true
    setSending(true)
    setError('')
    try {
      await onSent(await api.createTrade(friend.username, give, get))
    } catch (err) {
      setError(tradeError(err))
      setSending(false)
      sendingNow.current = false
    }
  }

  const cell = (e: Entry, list: string[], set: (v: string[]) => void, mineSide: boolean) => {
    const on = e.ids.some((id) => list.includes(id))
    const locked = mineSide && e.free.length === 0 // nessuna copia scambiabile: mazzo iniziale o di difesa
    const missing = !mineSide && !owned.has(e.card.cardId)
    const tag = locked ? (e.starter ? tx('Iniziale') : tx('Difesa')) : missing ? tx('Ti manca') : ''
    const lockedLabel = e.starter ? tx('carta del mazzo iniziale, non scambiabile') : tx('nel mazzo di difesa, non scambiabile')
    const label = [e.card.name, `${e.ids.length} ${e.ids.length === 1 ? tx('copia') : tx('copie')}`, missing && tx('ti manca'), locked && lockedLabel, on && tx('sul tavolo')].filter(Boolean).join(', ')
    return (
      <li key={e.card.cardId}>
        <button type="button" className={`g-cella scambi-cella ${on ? 'g-cella--on scambi-cella--on' : ''}`} aria-pressed={on} aria-label={label} aria-disabled={locked || undefined} {...peek.bind(e.card)} onClick={() => !peek.swallow() && !locked && toggle(list, set, e)}>
          <span className="g-faccia">
            <CardFace card={e.card} sizes="(max-width: 767px) 30vw, 120px" />
            {e.ids.length > 1 && <span className="g-copie">×{e.ids.length}</span>}
            {tag && <span className={`scambi-tag ${locked ? 'scambi-tag--difesa' : ''}`}>{tag}</span>}
            <span className="scambi-spunta" aria-hidden="true">
              <svg viewBox="0 0 12 12"><path d="M2.5 6.2 5 8.6l4.5-5" /></svg>
            </span>
          </span>
          <span className="g-nome scambi-nome" aria-hidden="true" lang={e.card.textLocale}>{e.card.name}</span>
        </button>
      </li>
    )
  }

  const offer = draft.replaces ? tx('Offri la controproposta') : tx('Offri il patto')
  const status = error ? (
    <span className="patto__errore" role="alert">{error}</span>
  ) : (
    <span>{ready ? tx('Pronto: il patto si sigilla quando {0} accetta.', name) : tx('Metti sul tavolo almeno una carta per parte.')}</span>
  )

  return (
    <>
      <PactTable
        aria-label={tx('Patto con {0}', name)}
        state="aperto"
        composing
        mark={{ text: draft.replaces ? tx('Controproposta') : tx('Nuovo patto'), tone: 'nuovo' }}
        title={draft.replaces ? tx('Controproposta a {0}', name) : tx('Patto con {0}', name)}
        status={status}
        mine={{ label: tx('Tu offri'), cards: pick(give, mine), empty: tx('Scegli dalle tue carte qui sotto.') }}
        theirs={{ label: tx('Chiedi a {0}', name), cards: pick(get, theirs ?? []), empty: tx('Scegli dalle carte di {0}.', name) }}
        actions={
          <>
            <button type="button" className="q-btn q-btn--argento" aria-disabled={!ready || sending} onClick={() => void send()}>
              <span className="q-btn__in">{sending ? tx('Invio…') : offer}</span>
            </button>
            <button type="button" className="q-btn q-btn--acciaio" onClick={onCancel}>
              <span className="q-btn__in">{tx('Lascia perdere')}</span>
            </button>
          </>
        }
      >
        {/* Su telefono le due collezioni non stanno insieme: si sceglie quale guardare. */}
        <div className="coll-chips patto__lati" role="radiogroup" aria-label={tx('Quali carte')} onKeyDown={onRadioKeyDown}>
          {([['mie', tx('Le tue carte'), give.length], ['sue', tx('Carte di {0}', name), get.length]] as [Side, string, number][]).map(([id, label, n]) => (
            <button key={id} type="button" role="radio" className="m-chip" aria-checked={side === id} tabIndex={side === id ? 0 : -1} onClick={() => setSide(id)}>
              {label} <span className="m-chip__n">{n}</span>
            </button>
          ))}
        </div>
        <div className="patto__scelta" data-lato={side}>
          <section className="patto__raccolta patto__raccolta--mie" aria-labelledby="patto-mie">
            <div className="patto__raccolta-testa">
              <h3 id="patto-mie" className="patto__lato">{tx('Le tue carte')}</h3>
              <div className="coll-chips" role="radiogroup" aria-label={tx('Filtra le tue carte')} onKeyDown={onRadioKeyDown}>
                {(['doppioni', 'tutte'] as Filter[]).map((f) => (
                  <button key={f} type="button" role="radio" className="m-chip" aria-checked={filter === f} tabIndex={filter === f ? 0 : -1} onClick={() => setFilter(f)}>
                    {f === 'doppioni' ? tx('Doppioni') : tx('Tutte')}
                  </button>
                ))}
              </div>
            </div>
            {nothingToGive ? (
              <p className="scambi-vuoto">{tx('Le carte dei mazzi iniziali e quelle nei mazzi di difesa non si scambiano. Apri un pacchetto per avere carte da offrire.')}</p>
            ) : shown.length ? (
              <ul className="scambi-griglia">{shown.map((e) => cell(e, give, setGive, true))}</ul>
            ) : (
              <p className="scambi-vuoto">{tx('Non hai doppioni. Scegli «Tutte» per vedere ogni carta.')}</p>
            )}
          </section>

          <section className="patto__raccolta patto__raccolta--sue" aria-labelledby="patto-sue">
            <div className="patto__raccolta-testa">
              <h3 id="patto-sue" className="patto__lato">{tx('Carte di {0}', name)}</h3>
              <span className="scambi-nota">{tx('«Ti manca»: non è ancora nella tua collezione.')}</span>
            </div>
            {loadError ? (
              <p className="scambi-vuoto" role="alert">{loadError}</p>
            ) : !theirs ? (
              <p className="scambi-vuoto" role="status">{tx('Caricamento delle carte di {0}…', name)}</p>
            ) : theirEntries.length ? (
              <ul className="scambi-griglia">{theirEntries.map((e) => cell(e, get, setGet, false))}</ul>
            ) : (
              <p className="scambi-vuoto">{tx('{0} non ha carte da scambiare: le carte dei mazzi iniziali e di difesa non si possono chiedere.', name)}</p>
            )}
          </section>
        </div>
      </PactTable>
      {peek.layer}

    </>
  )
}
