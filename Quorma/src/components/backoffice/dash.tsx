/* oxlint-disable react/only-export-components -- pezzi della dashboard e i loro aiuti, usati insieme */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { toAdminError, type AdminError } from '../../lib/admin'
import { locale, tx } from '../../lib/i18n'
import { uiZoom } from '../../lib/zoom'
import { Btn, ErrorBox } from './parts'

// Pezzi della dashboard del backoffice: indicatori, grafici, paginazione, periodo e lettura dei dati.
// Grafici: forma e colori secondo la guida dataviz. Colonne per i conteggi di ogni giorno, una linea per un totale che
// cresce, barre orizzontali per confrontare voci. Un solo asse, al massimo due serie (petrolio ed ember, validate contro
// lo sfondo scuro), legenda quando le serie sono due, tooltip al passaggio e la tabella con i numeri sotto ogni grafico.

// ---------- Formati ----------
/** Un numero con il separatore delle migliaia; «—» se manca. */
export const num = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString(locale()))
/** Un numero con il segno (+ se positivo). */
export const signed = (n: number) => (n > 0 ? `+${num(n)}` : num(n))
/** Data e ora brevi nella lingua del sito; «—» se manca. */
export const dateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'
/** Un giorno ISO (2026-12-08) senza spostarlo di fuso: «8 dic». */
export const day = (iso: string, withYear = false) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) })
}
/** Oggi meno `days` giorni, come data ISO locale. */
export const isoDaysAgo = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ---------- Lettura ----------
/** Dati letti dal backend: si rileggono quando cambiano le dipendenze; i dati vecchi restano a schermo intanto. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<AdminError | null>(null)
  const [loading, setLoading] = useState(true)
  const last = useRef(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps)
  const reload = useCallback(async () => {
    const mine = ++last.current
    setLoading(true)
    try {
      const next = await run()
      if (mine !== last.current) return
      setData(next)
      setError(null)
    } catch (err) {
      if (mine === last.current) setError(toAdminError(err))
    } finally {
      if (mine === last.current) setLoading(false)
    }
  }, [run])
  useEffect(() => {
    void reload()
  }, [reload])
  return { data, error, loading, reload, setData }
}

/** Errore di lettura con «Riprova», o l'attesa. null quando i dati ci sono. */
export function LoadState({ error, loading, empty, onRetry }: { error: AdminError | null; loading: boolean; empty: boolean; onRetry: () => void }) {
  if (error)
    return (
      <ErrorBox error={error}>
        <Btn onClick={onRetry}>{tx('Riprova')}</Btn>
      </ErrorBox>
    )
  if (loading && empty) return <p className="bo-vuoto" role="status">{tx('Caricamento…')}</p>
  return null
}

// ---------- Indicatori ----------
/** Un indicatore: etichetta, valore, riga di contesto e tono (a posto o da guardare). */
export type KpiItem = { label: string; value: ReactNode; sub?: ReactNode; tone?: 'ok' | 'warn' }

/** Una fila di indicatori: etichetta, numero grande, una riga di contesto. */
export function Kpis({ items, label }: { items: KpiItem[]; label: string }) {
  return (
    <ul className="bo-kpi" aria-label={label}>
      {items.map((k) => (
        <li key={k.label} className={k.tone ? `bo-kpi__voce bo-kpi__voce--${k.tone}` : 'bo-kpi__voce'}>
          <span className="bo-kpi__etichetta">{k.label}</span>
          <b className="bo-kpi__valore">{k.value}</b>
          {k.sub && <span className="bo-kpi__sub">{k.sub}</span>}
        </li>
      ))}
    </ul>
  )
}

// ---------- Grafici ----------
/** Una serie di dati di un grafico: la chiave nelle righe, il nome nella legenda e il colore. */
export type Series = { key: string; label: string; color: 'petrolio' | 'ember' }
type Row = { day: string } & Record<string, number | string | null>

/** La larghezza dell'elemento, seguita al ridimensionamento. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

/** Un massimo «tondo» per l'asse: 1, 2, 5 × 10^n. */
function niceMax(v: number) {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const f = v / p
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p
}

const H = 180 // altezza dell'area del grafico
const PAD = { top: 10, right: 8, bottom: 24, left: 44 }

/**
 * Andamento giorno per giorno. `kind`: colonne (conteggi del giorno, una o due serie affiancate) o linea (un totale).
 * Il passaggio del mouse (o il focus con le frecce) mostra il giorno e i valori; sotto, la tabella con tutti i numeri.
 */
export function DayChart({ title, rows, series, kind = 'columns', format = num }: { title: string; rows: Row[]; series: Series[]; kind?: 'columns' | 'line'; format?: (n: number) => string }) {
  const [box, width] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const id = useId()
  const values = rows.flatMap((r) => series.map((s) => Number(r[s.key] ?? 0)))
  const max = niceMax(Math.max(0, ...values))
  const plotW = Math.max(0, width - PAD.left - PAD.right)
  const step = rows.length ? plotW / rows.length : 0
  const y = (v: number) => PAD.top + H - (v / max) * H
  const x = (i: number) => PAD.left + step * i + step / 2
  const ticks = Number.isInteger(max / 2) ? [0, max / 2, max] : [0, max] // conteggi: niente tacche a metà unità
  const labelEvery = Math.max(1, Math.ceil(rows.length / Math.max(1, Math.floor(plotW / 70))))
  const empty = values.every((v) => v === 0)

  // colonne: 2px di spazio tra le serie dello stesso giorno, la cima arrotondata di 4px solo se la colonna è abbastanza alta
  const gap = series.length > 1 ? 2 : 0
  const groupW = Math.max(2, Math.min(28, step * 0.7))
  const barW = Math.max(1, (groupW - gap * (series.length - 1)) / series.length)
  const bar = (v: number, i: number, k: number, color: string) => {
    const h = (v / max) * H
    if (h <= 0) return null
    const bx = x(i) - groupW / 2 + k * (barW + gap)
    const r = Math.min(4, barW / 2, h)
    const top = PAD.top + H - h
    const d = `M${bx},${PAD.top + H} V${top + r} Q${bx},${top} ${bx + r},${top} H${bx + barW - r} Q${bx + barW},${top} ${bx + barW},${top + r} V${PAD.top + H} Z`
    return <path key={`${i}-${k}`} d={d} className={`bo-serie bo-serie--${color}`} />
  }

  const tip = hover !== null && rows[hover] ? rows[hover] : null
  const tipLeft = hover !== null ? Math.min(Math.max(x(hover), 70), width - 70) : 0

  const onKey = (e: React.KeyboardEvent) => {
    if (!rows.length) return
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault()
      setHover((h) => {
        const cur = h ?? (e.key === 'ArrowRight' ? -1 : rows.length)
        return Math.min(rows.length - 1, Math.max(0, cur + (e.key === 'ArrowRight' ? 1 : -1)))
      })
    } else if (e.key === 'Escape') setHover(null)
  }

  return (
    <figure className="bo-grafico">
      <figcaption className="bo-grafico__testa">
        <span className="bo-grafico__titolo" id={`${id}-t`}>{title}</span>
        {series.length > 1 && (
          <span className="bo-legenda">
            {series.map((s) => (
              <span key={s.key}>
                <i className={`bo-legenda__segno bo-legenda__segno--${s.color}`} aria-hidden="true" />
                {s.label}
              </span>
            ))}
          </span>
        )}
      </figcaption>
      <div
        ref={box}
        className="bo-grafico__area"
        tabIndex={0}
        role="img"
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-d`}
        onKeyDown={onKey}
        onBlur={() => setHover(null)}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          if (!step) return
          const rect = e.currentTarget.getBoundingClientRect()
          const i = Math.floor(((e.clientX - rect.left) / uiZoom() - PAD.left) / step) // pixel della pagina: lib/zoom.ts
          setHover(i >= 0 && i < rows.length ? i : null)
        }}
      >
        {width > 0 && (
          <svg width={width} height={H + PAD.top + PAD.bottom} aria-hidden="true">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className={t === 0 ? 'bo-asse' : 'bo-griglia-linea'} />
                <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" className="bo-tacca">{format(t)}</text>
              </g>
            ))}
            {rows.map((r, i) =>
              (rows.length - 1 - i) % labelEvery === 0 ? (
                <text key={r.day} x={x(i)} y={PAD.top + H + 17} textAnchor="middle" className="bo-tacca">{day(r.day)}</text>
              ) : null,
            )}
            {hover !== null && <rect x={PAD.left + step * hover} y={PAD.top} width={step} height={H} className="bo-evidenza" />}
            {kind === 'columns'
              ? rows.map((r, i) => series.map((s, k) => bar(Number(r[s.key] ?? 0), i, k, s.color)))
              : series.map((s) => (
                  <g key={s.key}>
                    <polyline points={rows.map((r, i) => `${x(i)},${y(Number(r[s.key] ?? 0))}`).join(' ')} className={`bo-linea bo-linea--${s.color}`} />
                    {hover !== null && rows[hover] && <circle cx={x(hover)} cy={y(Number(rows[hover][s.key] ?? 0))} r={4.5} className={`bo-punto bo-punto--${s.color}`} />}
                  </g>
                ))}
          </svg>
        )}
        {empty && rows.length > 0 && <p className="bo-grafico__vuoto">{tx('Nessun dato in questo periodo')}</p>}
        {tip && (
          <div className="bo-tooltip" style={{ left: tipLeft }} role="status">
            <b>{day(tip.day, true)}</b>
            {series.map((s) => (
              <span key={s.key}>
                {series.length > 1 && <i className={`bo-legenda__segno bo-legenda__segno--${s.color}`} aria-hidden="true" />}
                {s.label}: <b>{format(Number(tip[s.key] ?? 0))}</b>
              </span>
            ))}
          </div>
        )}
      </div>
      <details className="bo-dati" id={`${id}-d`}>
        <summary>{tx('Mostra i numeri')}</summary>
        <div className="bo-scorri bo-scorri--basso">
          <table className="bo-tabella">
            <thead>
              <tr>
                <th scope="col">{tx('Giorno')}</th>
                {series.map((s) => (
                  <th key={s.key} scope="col" className="bo-num">{s.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.day}>
                  <td>{day(r.day, true)}</td>
                  {series.map((s) => (
                    <td key={s.key} className="bo-num">{format(Number(r[s.key] ?? 0))}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}

/** Voci a confronto: una barra orizzontale per voce, il valore scritto accanto (nessun colore da decifrare). */
export function Bars({ title, rows, format = num }: { title: string; rows: { label: string; value: number; sub?: string }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <figure className="bo-grafico">
      <figcaption className="bo-grafico__testa">
        <span className="bo-grafico__titolo">{title}</span>
      </figcaption>
      {rows.length === 0 ? (
        <p className="bo-vuoto">{tx('Nessun dato in questo periodo')}</p>
      ) : (
        <ul className="bo-barre">
          {rows.map((r) => (
            <li key={r.label}>
              <span className="bo-barre__nome">{r.label}</span>
              <span className="bo-barre__binario" aria-hidden="true">
                <i style={{ width: `${(r.value / max) * 100}%` }} />
              </span>
              <span className="bo-barre__valore">
                {format(r.value)}
                {r.sub && <small>{r.sub}</small>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </figure>
  )
}

// ---------- Elenchi ----------
/** Avanti e indietro tra le pagine di un elenco. */
export function Pager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size))
  if (total <= size) return total > 0 ? <p className="bo-pagine">{total === 1 ? tx('1 risultato') : tx('{0} risultati', num(total))}</p> : null
  return (
    <nav className="bo-pagine" aria-label={tx('Pagine')}>
      <button type="button" className="bo-link" disabled={page === 0} onClick={() => onPage(page - 1)}>{tx('← Precedente')}</button>
      <span>{tx('Pagina {0} di {1} · {2} risultati', page + 1, pages, num(total))}</span>
      <button type="button" className="bo-link" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>{tx('Successiva →')}</button>
    </nav>
  )
}

/** Un'etichetta di stato: colore e testo insieme, mai il colore da solo. */
export function Status({ tone, children }: { tone: 'ok' | 'warn' | 'off' | 'info'; children: ReactNode }) {
  return <span className={`bo-stato bo-stato--${tone}`}>{children}</span>
}

// ---------- Periodo ----------
/** Un periodo delle statistiche: date ISO, estremi compresi. */
export type Period = { from: string; to: string }
const PRESETS = [7, 30, 90]

/** Il periodo delle statistiche: tre scorciatoie o due date. */
export function PeriodPicker({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const today = isoDaysAgo(0)
  const active = PRESETS.find((d) => value.to === today && value.from === isoDaysAgo(d - 1))
  return (
    <div className="bo-periodo" role="group" aria-label={tx('Periodo')}>
      <div className="bo-segmenti">
        {PRESETS.map((d) => (
          <button key={d} type="button" aria-pressed={active === d} onClick={() => onChange({ from: isoDaysAgo(d - 1), to: today })}>
            {tx('{0} giorni', d)}
          </button>
        ))}
      </div>
      <label>
        <span>{tx('Dal')}</span>
        <input type="date" className="bo-input" value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} />
      </label>
      <label>
        <span>{tx('Al')}</span>
        <input type="date" className="bo-input" value={value.to} min={value.from} max={today} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} />
      </label>
    </div>
  )
}
