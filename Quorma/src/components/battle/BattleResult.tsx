import { factions } from '../../data/factions'
import { resultLabel } from '../../data/profile'
import { fmt, type BattleGame, type SideStats } from '../../lib/battle'
import { formatCredits } from '../../lib/balance'
import { seriesScore, signed, type SeriesResponse } from '../../lib/series'
import CreatureCard from '../cards/CreatureCard'
import CardName from '../cards/CardName'
import { locale, tx, txAll } from '../../lib/i18n'

/** Una partita il cui replay non è arrivato, con la frase del backend (motore giù, versione non attiva…). */
export type MissingGame = { n: number; message: string }

type Props = {
  series: SeriesResponse
  games: BattleGame[]
  missing?: MissingGame[]
  onClose: () => void
  onOpenMatches: () => void
}

// Una riga per motivo: di solito tutte le partite mancano per lo stesso (una serie vecchia ha una sola versione).
function missingLines(missing: MissingGame[]) {
  const byMessage = new Map<string, number[]>()
  for (const m of missing) byMessage.set(m.message, [...(byMessage.get(m.message) ?? []), m.n])
  const list = new Intl.ListFormat(locale(), { type: 'conjunction' })
  return [...byMessage].map(([message, ns]) =>
    ns.length === 1 ? tx('Partita {0} non rivedibile: {1}', ns[0], message) : tx('Partite {0} non rivedibili: {1}', list.format(ns.map(String)), message),
  )
}

const ROWS: [keyof SideStats, string][] = txAll([
  ['damage', 'Danni alle creature'],
  ['spill', 'Danni alla vita'],
  ['kills', 'Creature distrutte'],
  ['lost', 'Creature perse'],
])

const sum = (games: BattleGame[], who: 'me' | 'them', key: keyof SideStats) => games.reduce((n, g) => n + g.stats[who][key], 0)

/**
 * Il risultato della serie: verdetto (con punti e crediti se è una Classificata), partita per partita, confronto dei totali e la carta che ha inflitto più danni.
 */
export default function BattleResult({ series, games, missing: unavailable = [], onClose, onOpenMatches }: Props) {
  const score = seriesScore(series)
  const mvp = games.flatMap((g) => (g.stats.mvp ? [g.stats.mvp] : [])).reduce<BattleGame['stats']['mvp']>((best, m) => (!best || m.damage > best.damage ? m : best), null)
  const turns = games.reduce((n, g) => n + g.stats.turns, 0)
  const missing = games.length < series.games.length
  const ranked = series.kind === 'RANKED'
  const points = series.ratingChange ?? null
  const credits = series.creditsEarned ?? 0

  return (
    <div className="bt-esito">
      <header className={`bt-verdetto bt-verdetto--${score.result}`}>
        <span className="bt-rombo" aria-hidden="true" />
        <h2>{resultLabel[score.result]}</h2>
        <p><b>{score.won}–{score.lost}</b>{' '}{tx('contro {0}', score.opponent)}{turns > 0 && tx(' · {0} turni', turns)}</p>
        {ranked && (points != null || credits > 0) && (
          <ul className="bt-premi" aria-label={tx('Classificata')}>
            {points != null && (
              <li className={points < 0 ? 'bt-premi--giu' : undefined}><b>{signed(points)}</b> {tx('punti')}</li>
            )}
            {credits > 0 && <li><b>+{formatCredits(credits)}</b> {tx('Schegge')}</li>}
          </ul>
        )}
      </header>

      {unavailable.length > 0
        ? missingLines(unavailable).map((line) => <p key={line} className="bt-nota" role="status">{line}</p>)
        : missing && <p className="bt-nota" role="status">{tx('Il dettaglio di alcune partite non è disponibile adesso. Lo trovi nel profilo.')}</p>}

      {games.length > 0 && (
        <div className="bt-esito__corpo">
          <section className="bt-partite" aria-label={tx('Partite della serie')}>
            {games.map((g) => (
              <article key={g.n} className={`q-tela q-tela--arco bt-partita bt-partita--${g.stats.result}`}>
                <div className="q-tela__in">
                  <h3>{tx('Partita {0}', g.n)}</h3>
                  <strong>{resultLabel[g.stats.result]}</strong>
                  <p>{g.stats.reason}</p>
                  <dl>
                    <div><dt>{tx('Con')}</dt><dd>{factions[g.factions[g.me]].name}</dd></div>
                    <div><dt>{tx('Turni')}</dt><dd>{g.stats.turns}</dd></div>
                    <div><dt>{tx('Vita finale')}</dt><dd>{fmt(g.stats.lifeMe)} – {fmt(g.stats.lifeThem)}</dd></div>
                    <div><dt>{tx('Mano migliore')}</dt><dd>{tx(g.stats.best)}</dd></div>
                  </dl>
                </div>
                <span className="q-borchia q-borchia--n" />
              </article>
            ))}
          </section>

          <section className="bt-totali" aria-labelledby="bt-totali">
            <h3 id="bt-totali">{tx('Statistiche della serie')}</h3>
            <table>
              <thead>
                <tr><th scope="col"><span className="sr-only">{tx('Statistica')}</span></th><th scope="col">{tx('Tu')}</th><th scope="col">{score.opponent}</th></tr>
              </thead>
              <tbody>
                {ROWS.map(([key, label]) => (
                  <tr key={key}>
                    <th scope="row">{label}</th>
                    <td>{fmt(sum(games, 'me', key))}</td>
                    <td>{fmt(sum(games, 'them', key))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {mvp && (
              <div className="bt-mvp">
                <div className="bt-mvp__carta"><CreatureCard card={mvp.card} sizes="96px" /></div>
                <div>
                  <h4>{tx('Carta migliore')}</h4>
                  <strong><CardName name={mvp.card.name} /></strong>
                  <p>{tx('{0} danni · {1} {2}', fmt(mvp.damage), mvp.kills, mvp.kills === 1 ? tx('creatura distrutta') : tx('creature distrutte'))}</p>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      <div className="bt-esito__azioni">
        <button type="button" className="q-btn q-btn--acciaio" onClick={onOpenMatches}>
          <span className="q-btn__in">{tx('Vedi nel profilo')}</span>
        </button>
        <button type="button" className="q-btn q-btn--argento" onClick={onClose} autoFocus>
          <span className="q-btn__in">{tx('Chiudi')}</span>
        </button>
      </div>
    </div>
  )
}
