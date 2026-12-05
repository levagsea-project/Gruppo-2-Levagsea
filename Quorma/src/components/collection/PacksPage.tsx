import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react'
import { factions } from '../../data/factions'
import type { FactionId } from '../../types/deck'
import { ApiError, GENERIC } from '../../lib/api'
import { packName, refreshUnopened, subscribeUnopened, unopenedPacks } from '../../lib/shop'
import CurrencyBar from '../layout/CurrencyBar'
import SealedPack from '../shop/SealedPack'
import '../../styles/collection.css'
import '../../styles/buste.css'
import { tx } from '../../lib/i18n'

type Props = { onOpen: (ids: string[]) => void; onShop: () => void; onCollection: () => void }
type Group = { key: string; packType: string; name: string | null; faction: FactionId; size: number; setName?: string; ids: string[] }

// Buste da aprire, una alla volta come in una vetrina: a sinistra il nome della busta fra due frecce, lo stato,
// l'azione e la descrizione; a destra la busta grande, con la successiva inclinata dietro.
// Le buste comprate e ancora chiuse (GET /packs/unopened) sono raggruppate per tipo e fazione. Poi si passa alla pagina
// Apertura, che le apre sul server.
export default function PacksPage({ onOpen, onShop, onCollection }: Props) {
  // Le buste chiuse: all'ingresso si rileggono dal server (possono essere state comprate o aperte da un altro dispositivo).
  const packs = useSyncExternalStore(subscribeUnopened, unopenedPacks)
  const [state, setState] = useState<'loading' | 'ready' | string>('loading') // stringa = messaggio d'errore
  const load = () => {
    setState('loading')
    refreshUnopened()
      .then(() => setState('ready'))
      .catch((err) => setState(err instanceof ApiError ? err.message : GENERIC))
  }
  useEffect(load, [])
  const groups = useMemo(() => {
    const map = new Map<string, Group>()
    for (const p of packs) {
      const key = `${p.packType}:${p.faction}`
      const g = map.get(key)
      if (g) g.ids.push(p.id)
      else map.set(key, { key, packType: p.packType, name: p.name, faction: p.faction, size: p.size, setName: p.set?.name, ids: [p.id] })
    }
    return [...map.values()]
  }, [packs])
  const [index, setIndex] = useState(0)
  const [qty, setQty] = useState(1) // quante buste del tipo scelto aprire insieme
  const n = groups.length
  // niente giro: ci si ferma alla prima e all'ultima busta
  const i = n ? Math.min(index, n - 1) : 0
  const sel = groups[i]
  const owned = sel?.ids.length ?? 0
  const q = Math.min(Math.max(qty, 1), Math.max(owned, 1))
  const first = i === 0
  const last = i >= n - 1
  const go = (step: number) => {
    const to = Math.min(Math.max(i + step, 0), n - 1)
    if (to === i) return
    setIndex(to)
    setQty(1)
  }
  const more = (d: number) => setQty(Math.min(Math.max(q + d, 1), owned))

  // tastiera: frecce per scorrere le buste, + e − per quante aprirne, Esc per tornare alla Collezione
  // (non mentre si scrive in un campo)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, dialog')) return
      if (e.key === 'Escape') onCollection()
      if (e.key === '+' || e.key === '=') more(1)
      if (e.key === '-') more(-1)
      if (n < 2) return
      if (e.key === 'ArrowLeft') go(-1)
      if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const back = (
    <button type="button" className="buste-indietro" onClick={onCollection}>
      <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2 3.5 6l4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      {tx('Collezione')}
      <kbd className="buste-esc" aria-hidden="true">Esc</kbd>
    </button>
  )

  if (!sel && state !== 'ready' && !packs.length) {
    return (
      <main className="page coll-page buste-page">
        <CurrencyBar />
        {back}
        <div className="buste-vuoto">
          {state === 'loading' ? (
            <p role="status">{tx('Caricamento dei pacchetti…')}</p>
          ) : (
            <>
              <p role="alert">{state}</p>
              <button type="button" className="q-btn q-btn--acciaio" onClick={load}><span className="q-btn__in">{tx('Riprova')}</span></button>
            </>
          )}
        </div>
      </main>
    )
  }

  if (!sel) {
    return (
      <main className="page coll-page buste-page">
        <CurrencyBar />
        {back}
        <div className="buste-vuoto">
          <h1 className="buste-nome">{tx('Nessun pacchetto')}</h1>
          <p>{tx('Non hai pacchetti da aprire. I pacchetti che compri nel negozio aspettano qui finché non li apri.')}</p>
          <button type="button" className="q-btn q-btn--argento q-btn--grande" onClick={onShop}><span className="q-btn__in">{tx('Vai al negozio')}</span></button>
        </div>
      </main>
    )
  }

  const f = factions[sel.faction]
  const name = packName(sel.packType, sel.name)

  return (
    <main className="page coll-page buste-page" style={{ '--tinta': f.tint, '--tinta-chiara': f.tintText } as CSSProperties}>
      <CurrencyBar />
      <div className="buste-corpo">
        <section className="buste-lato" aria-label={tx('Pacchetto scelto')}>
          {back}

          {/* lo stemma della fazione: l'illustrazione in un rombo d'argento */}
          <span className="buste-stemma" aria-hidden="true"><span style={{ backgroundImage: `url(${f.cover})`, backgroundPosition: f.coverFocus }} /></span>

          <div className="buste-giro">
            {n > 1 && (
              <button type="button" className="buste-freccia" aria-label={tx('Pacchetto precedente')} disabled={first} onClick={() => go(-1)}>
                <svg viewBox="0 0 16 32" aria-hidden="true"><path d="M12 3 4 16l8 13" /></svg>
              </button>
            )}
            <div className="buste-titolo" aria-live="polite">
              <h1 className="buste-nome">{name.replace(/^Pacchetto\s+/i, '')}</h1>
              <span className="buste-fazione">{f.name}</span>
            </div>
            {n > 1 && (
              <button type="button" className="buste-freccia" aria-label={tx('Pacchetto successivo')} disabled={last} onClick={() => go(1)}>
                <svg viewBox="0 0 16 32" aria-hidden="true"><path d="M4 3l8 13-8 13" /></svg>
              </button>
            )}
          </div>

          <div className="buste-stato">
            <span className="buste-sigillo">
              {sel.ids.length === 1 ? tx('1 da aprire') : tx('{0} da aprire', sel.ids.length)}
              <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1l5 5-5 5-5-5z" /></svg>
            </span>
            {n > 1 && <span className="buste-posizione">{tx('{0} di {1} tipi', i + 1, n)}</span>}
          </div>

          <div className="buste-azioni">
            {/* quante aprirne insieme: si aprono tutte in una sola schermata. C'è sempre, anche con una busta sola
                (spento), così la colonna non cambia altezza passando da un tipo all'altro */}
            <div className="buste-quante" role="group" aria-labelledby="buste-quante-titolo">
              <span id="buste-quante-titolo" className="q-elenco__titolo">{tx('Quante aprirne')}</span>
              <div className="buste-quante__riga">
                <button type="button" className={`m-chip buste-passo ${q <= 1 ? 'm-chip--off' : ''}`} aria-label={tx('Un pacchetto in meno')} disabled={q <= 1} onClick={() => more(-1)}>−</button>
                <output className="buste-numero" aria-live="polite">{q} <span className="m-chip__n">{tx('di {0}', owned)}</span></output>
                <button type="button" className={`m-chip buste-passo ${q >= owned ? 'm-chip--off' : ''}`} aria-label={tx('Un pacchetto in più')} disabled={q >= owned} onClick={() => more(1)}>+</button>
                <button type="button" className={`m-chip buste-tutte ${owned <= 1 ? 'm-chip--off' : ''}`} data-on={owned > 1 && q === owned} aria-pressed={owned > 1 && q === owned} disabled={owned <= 1} onClick={() => setQty(owned)}>{tx('Tutte')}</button>
              </div>
            </div>
            <button type="button" className="q-btn q-btn--argento q-btn--gioca buste-apri" onClick={() => onOpen(sel.ids.slice(0, q))}>
              <span className="q-btn__in">{q === 1 ? tx('Apri il pacchetto') : tx('Apri i pacchetti')}<span className="buste-conta">× {q}</span></span>
            </button>
          </div>

          {/* Tela doppia e ornata del design system (styles/cattedrale.css): l'unica ornata della schermata */}
          <div className="q-tela q-tela--doppia q-tela--ornata buste-descrizione">
            <div className="q-tela__in">
              <span className="q-tela__titolo">{tx('Pacchetto da {0} carte', sel.size)}</span>
              <span className="q-divisorio-giglio" aria-hidden="true"><span className="q-orn q-orn--giglio" /></span>
              <p className="q-tela__testo">{tx('Le carte si pescano quando apri il pacchetto e finiscono subito nella tua collezione: si rivelano una alla volta, premendole per girarle, oppure tutte insieme.')}</p>
              {sel.setName && <span className="q-tela__nota">{sel.setName}</span>}
            </div>
          </div>
        </section>

        {/* Carosello: la busta scelta al centro, le precedenti a sinistra e le successive a destra, senza giro
            (alla prima non c'è niente a sinistra, all'ultima niente a destra).
            Ogni busta ha la sua posizione (data-d = distanza dalla scelta) e scivola alla nuova quando si cambia. */}
        <div className="buste-scena" role="group" aria-roledescription={tx('carosello')} aria-label={tx('Pacchetti da aprire')}>
          {groups.map((g, gi) => {
            const d = gi - i
            const far = Math.abs(d) > 2
            const pos = far ? (d < 0 ? '-lontano' : 'lontano') : String(d)
            return (
              // la busta resta sempre montata (niente scatti quando cambia posto); non si preme: si cambia con le frecce
              <div key={g.key} className="buste-slot" data-d={pos} aria-hidden={d !== 0 || undefined}>
                <div className="buste-slot__busta">
                  <SealedPack code={g.packType} faction={g.faction} size={g.size} setName={g.setName} count={g.ids.length} />
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </main>
  )
}
