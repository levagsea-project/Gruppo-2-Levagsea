import { useEffect, useState } from 'react'
import { ApiError, GENERIC } from '../../lib/api'
import { isDemoSession } from '../../lib/auth'
import { locale, tx, txAll } from '../../lib/i18n'
import { getMyCardStats, type CardStats } from '../../lib/stats'

// Scheda "Carte": le cifre di ogni carta giocata (GET /me/stats/cards), per capire quali tenere nei mazzi.
// Una partita compare qualche secondo dopo la fine; le carte mai giocate non ci sono.

type Column = { key: Exclude<keyof CardStats, 'cardId' | 'cardCode' | 'name'> | 'winRate'; label: string; hint: string }
const COLUMNS: Column[] = txAll([
  { key: 'matchesPlayed', label: 'Partite', hint: 'Partite in cui la carta era nel mazzo' },
  { key: 'winRate', label: 'Vinte', hint: 'Percentuale di quelle partite vinte' },
  { key: 'timesDrawn', label: 'Pescata', hint: 'Volte in cui è stata pescata' },
  { key: 'damageDealt', label: 'Danni', hint: 'Danni inflitti' },
  { key: 'spillDamage', label: 'Traboccamento', hint: 'Danni all’avversario dopo le sue uccisioni' },
  { key: 'kills', label: 'Uccisioni', hint: 'Creature distrutte' },
])

const winRate = (c: CardStats) => (c.matchesPlayed ? c.matchesWon / c.matchesPlayed : 0)
const valueOf = (c: CardStats, key: Column['key']) => (key === 'winRate' ? winRate(c) : c[key])

/**
 * Scheda «Carte» del profilo: le cifre di ogni carta giocata (GET /me/stats/cards), per capire quali tenere nei mazzi.
 */
export default function CardsTab() {
  const [cards, setCards] = useState<CardStats[] | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [sort, setSort] = useState<Column['key']>('matchesPlayed')
  const demo = isDemoSession()

  useEffect(() => {
    if (demo) return setCards([])
    let current = true
    setError('')
    getMyCardStats()
      .then((c) => current && setCards(c))
      .catch((err: unknown) => current && setError(err instanceof ApiError ? err.message : GENERIC))
    return () => {
      current = false
    }
  }, [demo, attempt])

  const n = (v: number) => v.toLocaleString(locale())
  const sorted = cards ? [...cards].sort((a, b) => valueOf(b, sort) - valueOf(a, sort) || b.matchesPlayed - a.matchesPlayed) : []

  return (
    <div className="pf-body pf-carte">
      <section className="q-tela" aria-labelledby="pf-carte-titolo">
        <div className="q-tela__in">
          <h2 id="pf-carte-titolo" className="pf-heading">{tx('Le tue carte in partita')}</h2>
          <p className="pf-nota-mani">{tx('Le cifre di ogni carta che hai giocato, per scegliere cosa tenere nei mazzi. Tocca una colonna per ordinare.')}</p>

          <div aria-live="polite">
            {error && (
              <p className="pf-avviso pf-avviso--errore" role="alert">
                {error}{' '}
                <button type="button" onClick={() => setAttempt((a) => a + 1)}>{tx('Riprova')}</button>
              </p>
            )}
            {!error && cards === null && <p className="pf-avviso">{tx('Carico le statistiche delle carte…')}</p>}
            {cards?.length === 0 && (
              <p className="pf-empty">{demo ? tx('Non disponibile in modalità demo') : tx('Nessuna carta giocata ancora: dopo la prima partita qui trovi le cifre di ogni carta.')}</p>
            )}
          </div>

          {sorted.length > 0 && (
            <div className="pf-tabella-wrap">
              <table className="pf-tabella">
                <thead>
                  <tr>
                    <th scope="col">{tx('Carta')}</th>
                    {COLUMNS.map((c) => (
                      <th key={c.key} scope="col" aria-sort={sort === c.key ? 'descending' : 'none'}>
                        <button type="button" title={c.hint} onClick={() => setSort(c.key)}>
                          {c.label}
                          <span aria-hidden="true">{sort === c.key ? ' ▾' : ''}</span>
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((c) => (
                    <tr key={c.cardId}>
                      <th scope="row">{c.name}</th>
                      <td>{n(c.matchesPlayed)}</td>
                      <td>{c.matchesPlayed ? `${Math.round(winRate(c) * 100)}%` : '—'}</td>
                      <td>{n(c.timesDrawn)}</td>
                      <td>{n(c.damageDealt)}</td>
                      <td>{n(c.spillDamage)}</td>
                      <td>{n(c.kills)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
