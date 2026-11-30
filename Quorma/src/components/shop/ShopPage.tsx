import { useEffect, useRef, useState } from 'react'
import { factions } from '../../data/factions'
import { ApiError, GENERIC, translate } from '../../lib/api'
import { isDemoSession } from '../../lib/auth'
import { formatCredits, refreshBalance, setBalance, useBalance } from '../../lib/balance'
import { getCollection } from '../../lib/cards'
import { buyPack, isUncertain, listPacks, newPurchaseKey, packName, type OpenedPack, type PackType } from '../../lib/shop'
import type { FactionId } from '../../types/deck'
import CurrencyBar from '../layout/CurrencyBar'
import PageTitle from '../layout/PageTitle'
import BuyConfirm from './BuyConfirm'
import SealedPack from './SealedPack'
import '../../styles/collection.css'
import { tx } from '../../lib/i18n'

const FACTION_IDS: FactionId[] = ['artificiali', 'umani']
const QUANTITIES = [1, 5, 10]
const fmt = formatCredits

// Il rombo della Valuta 2, lo stesso della barra in alto.
const PriceIcon = () => (
  <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="rgba(74,166,173,0.25)" stroke="var(--petrol-500)" strokeWidth="2" strokeLinejoin="round">
    <path d="M12 2 21 12l-9 10-9-10z" />
  </svg>
)

type Props = { onOpenPacks: (ids: string[]) => void }

// Negozio (design: Pagina-Negozio). Il backend ha una sola valuta di acquisto e nessuna offerta:
// si sceglie busta, fazione e quantità. L'acquisto apre le buste, che restano da rivelare in Collezione.
export default function ShopPage({ onOpenPacks }: Props) {
  const demo = isDemoSession()
  const [packs, setPacks] = useState<PackType[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [code, setCode] = useState('')
  const [faction, setFaction] = useState<FactionId>('artificiali')
  const [qty, setQty] = useState(1)
  const [buying, setBuying] = useState(false)
  const [error, setError] = useState('')
  const [bought, setBought] = useState<OpenedPack[]>([])
  const credits = useBalance() // null = lettura non riuscita: in quel caso a dire se basta è il backend, all'acquisto
  const [uncertain, setUncertain] = useState(false) // l'ultimo acquisto può essere ripreso senza pagare due volte
  const [retryWhat, setRetryWhat] = useState<string | null>(null) // quale acquisto si può riprendere
  const [confirming, setConfirming] = useState(false) // conferma per ×5 e ×10
  const retry = useRef<{ what: string; key: string; left: number } | null>(null) // acquisto dall'esito incerto

  const load = () => {
    setLoadError('')
    listPacks()
      .then((list) => {
        setPacks(list)
        setCode((c) => c || (list.find((p) => p.featured) ?? list[0])?.code || '')
      })
      .catch((err) => setLoadError(err instanceof ApiError ? err.message : GENERIC))
  }
  useEffect(() => {
    if (!demo) load()
  }, [demo])

  const pack = packs?.find((p) => p.code === code) ?? null
  const total = pack ? pack.price * qty : 0
  const missing = credits === null ? 0 : Math.max(0, total - credits)
  // Stessa busta, fazione e quantità di un acquisto dall'esito incerto: si riprende, senza pagare di nuovo ciò che è passato.
  const resuming = !!pack && retryWhat === `${pack.code}:${faction}:${qty}`
  const short = missing > 0 && !resuming

  const askToBuy = () => {
    if (!pack || buying || short) return
    if (qty > 1 && !resuming) setConfirming(true)
    else void buy()
  }

  const buy = async () => {
    if (!pack || buying) return
    setBuying(true)
    setUncertain(false)
    setError('')
    setBought([])
    // Serve solo per dire "nuova" o "doppione": se non arriva, l'acquisto va avanti lo stesso.
    const owned = await getCollection().then((c) => new Set(c.cards.map((x) => x.cardId))).catch(() => null)
    const what = `${pack.code}:${faction}:${qty}`
    // Dopo un esito incerto si riprende da dove ci si era fermati, con la stessa chiave: niente buste in più.
    const resumed = retry.current?.what === what ? retry.current : null
    const count = resumed?.left ?? qty
    const done: OpenedPack[] = []
    try {
      for (let i = 0; i < count; i++) {
        const key = i === 0 && resumed ? resumed.key : newPurchaseKey()
        retry.current = { what, key, left: count - i }
        const r = await buyPack(pack.code, faction, key, owned)
        retry.current = null
        done.push(r.pack)
        setBalance(r.creditsAfter)
      }
    } catch (err) {
      if (isUncertain(err)) setUncertain(true)
      else retry.current = null
      void refreshBalance() // l'acquisto può essere passato anche se la risposta non è arrivata
      const message = err instanceof ApiError ? err.message : GENERIC
      const partial = done.length === 1 ? tx('Acquistato 1 pacchetto su {0}.', count) : tx('Acquistati {0} pacchetti su {1}.', done.length, count)
      setError(done.length ? `${partial} ${message}` : message)
    } finally {
      setRetryWhat(retry.current?.what ?? null)
      setBought(done)
      setBuying(false)
    }
  }

  const pick = (fn: () => void) => {
    fn()
    setBought([])
    setError('')
  }

  return (
    <main className="page shop-page">
      <CurrencyBar always />
      <PageTitle title={tx('NEGOZIO')} subtitle={tx('PACCHETTI')} />

      <div className="shop-corpo">
        <section aria-label={tx('Articoli')} className="shop-articoli">
          <div className="q-marker shop-testa">
            <h2 className="sr-only">{tx('Pacchetti')}</h2>
            <div className="coll-chips" role="group" aria-label={tx('Sezione del negozio')}>
              <span className="m-chip" data-on="true">{tx('Pacchetti')}</span>
            </div>
            <span className="q-marker__line" />
          </div>

          {demo ? (
            <p className="coll-vuoto">{tx('In modalità demo il negozio non è disponibile: serve il backend.')}</p>
          ) : loadError ? (
            <div className="coll-vuoto" role="alert">
              <p>{loadError}</p>
              <button type="button" className="q-btn q-btn--acciaio" onClick={load}><span className="q-btn__in">{tx('Riprova')}</span></button>
            </div>
          ) : !packs ? (
            <p className="coll-vuoto" role="status">{tx('Caricamento dei pacchetti…')}</p>
          ) : packs.length === 0 ? (
            <p className="coll-vuoto">{tx('Nessun pacchetto in vendita al momento.')}</p>
          ) : (
            <div className="shop-matrice">
              <div role="radiogroup" aria-label={tx('Scegli un pacchetto')} className="shop-fazioni">
                {FACTION_IDS.map((f) => (
                  <div key={f} className="shop-fazione">
                    <h3 className="shop-fazione__nome">{factions[f].name}</h3>
                    <div className="shop-griglia">
                      {packs.map((p) => {
                        const on = p.code === code && f === faction
                        return (
                          <button
                            key={p.code}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            aria-label={tx('{0}, {1}: {2} carte, {3} Valuta 2{4}', packName(p.code), factions[f].name, p.size, fmt(p.price), p.featured ? tx(', in evidenza') : '')}
                            className="pick shop-busta"
                            onClick={() =>
                              pick(() => {
                                setCode(p.code)
                                setFaction(f)
                              })
                            }
                          >
                            <SealedPack code={p.code} faction={f} size={p.size} setName={p.set.name} featured={p.featured} />
                            <span className="shop-busta__nome">{packName(p.code).replace(/^Pacchetto\s+/i, '')}</span>
                            <span className="n-prezzo"><PriceIcon />{fmt(p.price)}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section aria-label={tx('Acquisto')} className="q-tela shop-acquisto">
          <div className="q-tela__in" aria-live="polite">
            <h2 className="q-elenco__titolo">{tx('Acquisto')}</h2>
            {pack ? (
              <>
                <span className="shop-nome">
                  <b>{packName(pack.code)}</b>
                  <small>{factions[faction].name}</small>
                </span>
                <span className="q-divisorio" />
                <div className="shop-blocco">
                  <span className="q-elenco__titolo">{tx('Contiene {0} carte', pack.size)}</span>
                  <ul className="shop-contenuto">
                    {Object.entries(pack.slots).filter(([, n]) => n > 0).map(([tier, n]) => (
                      <li key={tier}><span>{translate(`game.tier.${tier.toLowerCase()}`)}</span><b>{n}</b></li>
                    ))}
                    {pack.supportSlots > 0 && <li><span>{tx('Magie o equipaggiamenti')}</span><b>{pack.supportSlots}</b></li>}
                  </ul>
                </div>

                <div className="shop-cassa">
                  <div className="shop-blocco shop-blocco--qta">
                    <span className="q-elenco__titolo">{tx('Quantità')}</span>
                    <div className="shop-qta" role="radiogroup" aria-label={tx('Quantità')}>
                      {QUANTITIES.map((n) => (
                        <button key={n} type="button" role="radio" aria-checked={qty === n} className="m-chip" onClick={() => pick(() => setQty(n))}>
                          × {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <dl className="shop-conti">
                    <div><dt>{tx('Saldo')}</dt><dd>{credits === null ? tx('Non disponibile') : fmt(credits)}</dd></div>
                    <div><dt>{tx('Totale')}</dt><dd>− {fmt(total)}</dd></div>
                    {credits !== null && <div className="shop-conti__dopo"><dt>{tx('Dopo l\'acquisto')}</dt><dd>{missing > 0 ? '—' : fmt(credits - total)}</dd></div>}
                  </dl>

                  {short && bought.length === 0 && <p className="m-regola m-regola--errore">{tx('Ti mancano {0} Valuta 2 per questo acquisto.', fmt(missing))}</p>}
                  {error && <p className="m-regola m-regola--errore" role="alert">{error}</p>}

                  {bought.length > 0 && !(error && uncertain) ? (
                    <div className="shop-fatto">
                      <b>{tx('Acquisto completato')}</b>
                      <span>{bought.length === 1 ? tx('Il pacchetto è pronto da aprire.') : tx('{0} pacchetti sono pronti da aprire.', bought.length)}</span>
                      <div className="shop-fatto__azioni">
                        <button type="button" className="q-btn q-btn--acciaio" onClick={() => setBought([])}>
                          <span className="q-btn__in">{tx('Più tardi')}</span>
                        </button>
                        <button type="button" className="q-btn q-btn--argento" onClick={() => onOpenPacks(bought.map((p) => p.id))}>
                          <span className="q-btn__in">{tx('Apri ora')}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="q-btn q-btn--argento shop-compra"
                      disabled={buying || short}
                      aria-busy={buying}
                      aria-label={buying || resuming ? undefined : tx('Acquista {0} per {1} Valuta 2', qty === 1 ? tx('1 pacchetto') : tx('{0} pacchetti', qty), fmt(total))}
                      onClick={askToBuy}
                    >
                      <span className="q-btn__in">{buying ? tx('Acquisto…') : resuming ? tx('Riprova l’acquisto') : tx('Acquista · {0}', fmt(total))}</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p className="coll-nota-testo">{tx('Scegli un pacchetto.')}</p>
            )}
          </div>
        </section>
      </div>

      {confirming && pack && (
        <BuyConfirm
          qty={qty}
          packLabel={packName(pack.code)}
          factionName={factions[faction].name}
          total={total}
          credits={credits}
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false)
            void buy()
          }}
        />
      )}
    </main>
  )
}
