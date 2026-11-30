import type { Overview } from '../../data/profile'
import { factions } from '../../data/factions'
import { tx } from '../../lib/i18n'

// Colonna centrale della panoramica. Tutti i numeri arrivano da `overview`, calcolato dallo storico (lib/stats.ts).
// Vittorie e sconfitte contano le serie (al meglio delle 3); le mani contano i turni delle partite di cui
// conosciamo il log (giocate da questo browser o aperte nel dettaglio).
export default function StatsPanel({ ready, overview }: { ready: boolean; overview: Overview }) {
  const { total, wins, losses, draws, detailed, hands, bestHand, faction } = overview
  const numbers = [
    { label: tx('Serie'), value: total },
    { label: tx('Vittorie'), value: wins, extra: total ? `${Math.round((wins / total) * 100)}%` : undefined },
    { label: tx('Sconfitte'), value: losses },
    { label: tx('Pareggi'), value: draws },
  ]

  return (
    <section className="pf-stats" aria-label={tx('Statistiche')} aria-busy={!ready}>
      <h2 className="pf-heading">{tx('Statistiche')}</h2>
      {ready && total === 0 && <p className="pf-soon">{tx('Gioca la tua prima serie: qui compariranno le statistiche.')}</p>}

      <div className="pf-numbers">
        {numbers.map((n) => (
          <div key={n.label}>
            <b>{ready ? n.value : '—'}</b>
            <span>{n.label}</span>
            {n.extra && <small>{n.extra}</small>}
          </div>
        ))}
      </div>

      <span className="pf-label">{tx('Mani più frequenti')}</span>
      {hands.length === 0 ? (
        <p className="pf-empty pf-nohands">
          {total > 0 ? tx('Apri una partita nella scheda Partite per leggerne le mani.') : tx('Nessuna mano ancora.')}
        </p>
      ) : (
        <>
          <ul className="pf-bars">
            {hands.map((h) => (
              <li key={h.name}>
                <span>{tx(h.name)}</span>
                <span className="pf-bar"><span style={{ width: `${h.percent}%` }} /></span>
                <span className="pf-pct">{h.percent}%</span>
              </li>
            ))}
          </ul>
          <p className="pf-nota-mani">{tx('Su {0} {1} di cui conosco i turni.', detailed, detailed === 1 ? tx('partita') : tx('partite'))}</p>
        </>
      )}

      <div className="pf-highlights">
        <div>
          <span className="pf-label">{tx('Mano migliore')}</span>
          <strong>{bestHand ? tx(bestHand.name) : '—'}</strong>
          <small>{bestHand ? tx('Ottenuta {0} {1}', bestHand.times, bestHand.times === 1 ? tx('volta') : tx('volte')) : total > 0 ? tx('Apri una partita per scoprirla') : tx('Nessuna mano ancora')}</small>
        </div>
        <div>
          <span className="pf-label">{tx('Fazione più vincente')}</span>
          <strong>{faction ? factions[faction.id].name : '—'}</strong>
          <small>{faction ? tx('{0}% di vittorie su {1} {2}', faction.percent, faction.games, faction.games === 1 ? tx('partita') : tx('partite')) : tx('Nessuna partita')}</small>
        </div>
      </div>
    </section>
  )
}
