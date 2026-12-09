import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { factions } from '../../data/factions'
import { creatureTier } from '../../lib/cards'
import { ApiError, GENERIC } from '../../lib/api'
import { openPacks, packName, unopenedCount, type OpenedPack } from '../../lib/shop'
import CardFace from '../cards/CardFace'
import PageTitle from '../layout/PageTitle'
import '../../styles/collection.css'
import '../../styles/editor.css' // dorso delle carte coperte (.q-cg)
import { tx } from '../../lib/i18n'

type Props = { queue: string[]; onCollection: () => void; onShop: () => void; onPacks: () => void }

/**
 * Apertura delle buste (design: Pagina-Apertura). All'ingresso le buste scelte si aprono sul server
 * (POST /packs/{packId}/open): le carte si pescano allora ed entrano nella collezione, e qui si rivelano. Tutte le buste scelte stanno in una sola schermata, una riga per busta, e le carte si girano
 * da sole una dopo l'altra (le rare si fermano un attimo col lampo). Premere una carta la gira subito,
 * "Rivela tutte" salta la cascata. Se una busta non si apre (rete, pack.no_pool) resta chiusa e si può riprovare.
 */
export default function PackOpeningPage({ queue, onCollection, onShop, onPacks }: Props) {
  const [packs, setPacks] = useState<OpenedPack[]>([])
  const [opening, setOpening] = useState(true)
  const [error, setError] = useState('')
  // Apre le buste della coda non ancora aperte. Aprire di nuovo la stessa busta dà le stesse carte: riprovare è sicuro.
  const open = async (ids: string[]) => {
    setOpening(true)
    setError('')
    const r = await openPacks(ids)
    setPacks((now) => [...now, ...r.opened.filter((p) => !now.some((x) => x.id === p.id))])
    if (r.opened.length) setCascading(true) // le carte appena arrivate si girano da sole
    if (r.error) setError(r.error instanceof ApiError ? r.error.message : GENERIC)
    setOpening(false)
  }
  const tried = useRef(false)
  useEffect(() => {
    if (tried.current) return // in sviluppo React monta due volte: una sola apertura
    tried.current = true
    void open(queue)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue])
  const left = queue.filter((id) => !packs.some((p) => p.id === id)) // buste rimaste chiuse dopo un errore
  // tutte le carte in fila, nell'ordine in cui la cascata le gira; chiave "busta:carta"
  const order = useMemo(
    () => packs.flatMap((p, pi) => p.cards.map((c, i) => ({ key: `${pi}:${i}`, pi, i, tier: c.kind === 'CREATURE' ? creatureTier(c.rank) : 0 }))),
    [packs],
  )
  const [revealed, setRevealed] = useState<Set<string>>(new Set())
  const [cascading, setCascading] = useState(true)
  const revealedRef = useRef(revealed)
  revealedRef.current = revealed
  const rows = useRef<(HTMLElement | null)[]>([])

  const multi = packs.length > 1
  const total = order.length
  const allRevealed = total > 0 && revealed.size === total
  const reveal = (key: string) => setRevealed((r) => (r.has(key) ? r : new Set(r).add(key)))
  const revealAll = () => {
    setCascading(false)
    setRevealed(new Set(order.map((o) => o.key)))
  }

  // la cascata: più buste ci sono, più è svelta; dopo una carta rara una pausa per il lampo
  useEffect(() => {
    if (!cascading || !total) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      revealAll()
      return
    }
    const step = total <= 5 ? 320 : total <= 15 ? 200 : 130
    let k = 0
    let timer = 0
    const next = () => {
      while (k < total && revealedRef.current.has(order[k].key)) k++
      if (k >= total) {
        setCascading(false)
        return
      }
      const o = order[k++]
      reveal(o.key)
      if (multi && o.i === 0 && o.pi > 0) rows.current[o.pi]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
      timer = window.setTimeout(next, step + (o.tier >= 3 ? 650 : 0))
    }
    timer = window.setTimeout(next, 650) // dopo l'arrivo delle carte
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cascading, order])

  if (!packs.length && (opening || error)) {
    return (
      <main className="page open-page">
        <PageTitle title={tx('APERTURA')} subtitle={queue.length === 1 ? tx('1 PACCHETTO') : tx('{0} PACCHETTI', queue.length)} />
        <div className="coll-vuoto">
          {opening ? (
            <p role="status">{queue.length === 1 ? tx('Apertura del pacchetto…') : tx('Apertura dei pacchetti…')}</p>
          ) : (
            <>
              <p role="alert">{error}</p>
              <button type="button" className="q-btn q-btn--argento" onClick={() => void open(left)}><span className="q-btn__in">{tx('Riprova')}</span></button>
              <button type="button" className="q-btn q-btn--acciaio" onClick={onPacks}><span className="q-btn__in">{tx('Torna ai pacchetti')}</span></button>
            </>
          )}
        </div>
      </main>
    )
  }

  if (!packs.length) {
    return (
      <main className="page open-page">
        <PageTitle title={tx('APERTURA')} subtitle={tx('NESSUN PACCHETTO')} />
        <div className="coll-vuoto">
          <p>{tx('Non ci sono pacchetti da aprire.')}</p>
          <button type="button" className="q-btn q-btn--argento" onClick={onShop}><span className="q-btn__in">{tx('Vai al negozio')}</span></button>
        </div>
      </main>
    )
  }

  const known = (pi: number, i: number) => revealed.has(`${pi}:${i}`) && packs[pi].isNew[i] !== null && packs[pi].isNew[i] !== undefined
  const countNew = (pi: number) => packs[pi].cards.filter((_, i) => known(pi, i) && packs[pi].isNew[i]).length
  const nNew = packs.reduce((s, _, pi) => s + countNew(pi), 0)
  const nDup = packs.reduce((s, p, pi) => s + p.cards.filter((_, i) => known(pi, i) && !p.isNew[i]).length, 0)

  const first = packs[0]
  const sameKind = packs.every((p) => p.packType === first.packType && p.faction === first.faction)
  const subtitle = sameKind ? `${packName(first.packType, first.name)} · ${factions[first.faction].name}` : tx('{0} pacchetti', packs.length)

  return (
    <main className={`page open-page ${multi ? 'open-page--multi' : ''}`}>
      <div className="open-testa">
        <PageTitle title={tx('APERTURA')} subtitle={subtitle} />
        {multi && <span className="coll-nota">{tx('{0} pacchetti · {1} carte', packs.length, total)}</span>}
      </div>
      {(error || (opening && left.length > 0)) && (
        <p className="open-suggerimento open-suggerimento--errore" role={error ? 'alert' : 'status'}>
          {opening ? tx('Apertura degli altri pacchetti…') : <>{left.length === 1 ? tx('1 pacchetto non si è aperto e resta da aprire.') : tx('{0} pacchetti non si sono aperti e restano da aprire.', left.length)} {error}{' '}<button type="button" className="open-riprova" onClick={() => void open(left)}>{tx('Riprova')}</button></>}
        </p>
      )}
      <p className="open-suggerimento" aria-live="polite">
        {allRevealed ? tx('Tutte le carte sono nella tua collezione.') : cascading ? tx('Le carte si stanno girando.') : tx('Premi una carta per girarla.')}
      </p>

      <div className="open-buste">
        {packs.map((p, pi) => {
          const nuove = countNew(pi)
          return (
            <section key={p.id} ref={(el) => { rows.current[pi] = el }} className="open-busta" aria-label={multi ? tx('Pacchetto {0}', pi + 1) : tx('Carte del pacchetto')}>
              {multi && (
                <h2 className="open-busta__testa">
                  <span>{tx('Pacchetto {0}', pi + 1)}</span>
                  {nuove > 0 && <span className="open-busta__nuove">{nuove === 1 ? tx('1 nuova') : tx('{0} nuove', nuove)}</span>}
                </h2>
              )}
              <ul className="open-carte" style={{ '--n': p.cards.length } as CSSProperties}>
                {p.cards.map((c, i) => {
                  const key = `${pi}:${i}`
                  const on = revealed.has(key)
                  const isNew = p.isNew[i]
                  const note = !on || isNew === null || isNew === undefined ? '' : isNew ? tx('Nuova') : tx('Doppione')
                  return (
                    <li key={c.instanceId} className="open-carta" style={{ '--i': Math.min(i + pi * 2, 14) } as CSSProperties}>
                      <button
                        type="button"
                        className={`q-giro b-carta ${c.kind === 'CREATURE' ? `b-carta--t${creatureTier(c.rank)}` : ''} ${on && isNew ? 'b-nuova' : ''}`}
                        aria-pressed={on}
                        aria-label={on ? `${c.name}${note ? `, ${note.toLowerCase()}` : ''}` : tx('Carta coperta {0}, premi per girarla', i + 1)}
                        onClick={() => reveal(key)}
                      >
                        <span className="q-giro__dentro">
                          <span className="q-giro__faccia q-cg">
                            <span className="q-cg__campo b-dorso"><img src="/images/ui/logo-quorma.webp" alt="" /></span>
                          </span>
                          <span className="q-giro__faccia q-giro__retro">
                            <CardFace card={c} sizes={multi ? '(max-width: 767px) 30vw, 160px' : '(max-width: 767px) 44vw, 240px'} />
                          </span>
                        </span>
                      </button>
                      <span className={`b-nota ${isNew ? 'b-nota--nuova' : ''}`}>{note}</span>
                    </li>
                  )
                })}
              </ul>
            </section>
          )
        })}
      </div>

      <div className="open-azioni">
        <div className="open-conte" aria-live="polite">
          <span className="m-conta"><b>{revealed.size} / {total}</b><small>{tx('Rivelate')}</small></span>
          <span className="m-conta"><b>{nNew}</b><small>{tx('Nuove')}</small></span>
          <span className="m-conta"><b>{nDup}</b><small>{tx('Doppioni')}</small></span>
        </div>
        <div className="open-bottoni">
          {!allRevealed && (
            <button type="button" className="q-btn q-btn--acciaio" onClick={revealAll}>
              <span className="q-btn__in">{tx('Rivela tutte')}</span>
            </button>
          )}
          <button type="button" className="q-btn q-btn--acciaio" onClick={onCollection}><span className="q-btn__in">{tx('Vai alla Collezione')}</span></button>
          {/* finite queste, se restano altre buste comprate si torna a sceglierle */}
          {allRevealed && unopenedCount() > 0 && (
            <button type="button" className="q-btn q-btn--argento" onClick={onPacks}><span className="q-btn__in">{tx('Altri pacchetti da aprire')}</span></button>
          )}
        </div>
      </div>
    </main>
  )
}
