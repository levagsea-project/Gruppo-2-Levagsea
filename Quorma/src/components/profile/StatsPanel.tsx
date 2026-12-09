import type { Overview } from '../../data/profile'
import { factions } from '../../data/factions'
import { locale, tx } from '../../lib/i18n'

/**
 * Colonna centrale della panoramica (e profilo di un amico). Tutti i numeri arrivano da `overview` (lib/stats.ts):
 * dal backend, oppure calcolati dallo storico. Vittorie e sconfitte contano le serie (al meglio delle 3); le mani
 * contano i turni (dallo storico, solo quelli delle partite di cui conosciamo il log).
 * emptyText: la frase quando non ci sono serie (per un amico non è "gioca la tua prima serie").
 */
export default function StatsPanel({ ready, overview, emptyText }: { ready: boolean; overview: Overview; emptyText?: string }) {
  const { total, wins, losses, draws, detailed, turns, hands, bestHand, faction, combat } = overview
  const n = (v: number) => v.toLocaleString(locale())
  const fight = combat && [
    { label: tx('Partite'), value: n(combat.games), extra: combat.games ? tx('{0} vinte', n(combat.gamesWon)) : undefined },
    { label: tx('Danni inflitti'), value: n(combat.damage) },
    { label: tx('Traboccamento'), value: n(combat.spill) },
    { label: tx('Uccisioni'), value: n(combat.kills) }, // come nella scheda Carte: «Creature distrutte» andava a capo
  ]
  const fromHistory = detailed !== null // dallo storico le mani si leggono aprendo le partite
  const numbers = [
    { label: tx('Serie'), value: total },
    { label: tx('Vittorie'), value: wins, extra: total ? `${Math.round((wins / total) * 100)}%` : undefined },
    { label: tx('Sconfitte'), value: losses },
    { label: tx('Pareggi'), value: draws },
  ]

  return (
    <section className="pf-stats" aria-label={tx('Statistiche')} aria-busy={!ready}>
      <h2 className="pf-heading">{tx('Statistiche')}</h2>
      {ready && total === 0 && <p className="pf-soon">{emptyText ?? tx('Gioca la tua prima serie: qui compariranno le statistiche.')}</p>}

      <div className="pf-numbers">
        {numbers.map((n) => (
          <div key={n.label}>
            <b>{ready ? n.value : '—'}</b>
            <span>{n.label}</span>
            {n.extra && <small>{n.extra}</small>}
          </div>
        ))}
      </div>

      {fight && (
        <div className="pf-numbers pf-numbers--combattimento" aria-label={tx('Partite e combattimento')}>
          {fight.map((f) => (
            <div key={f.label}>
              <b>{ready ? f.value : '—'}</b>
              <span>{f.label}</span>
              {f.extra && <small>{f.extra}</small>}
            </div>
          ))}
        </div>
      )}

      <span className="pf-label">{tx('Mani più frequenti')}</span>
      {hands.length === 0 ? (
        <p className="pf-empty pf-nohands">
          {total > 0 && fromHistory ? tx('Apri una partita nella scheda Partite per leggerne le mani.') : tx('Nessuna mano ancora.')}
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
          <p className="pf-nota-mani">
            {fromHistory
              ? tx('Su {0} {1} di cui conosco i turni.', detailed, detailed === 1 ? tx('partita') : tx('partite'))
              : tx('Su {0} {1}.', turns, turns === 1 ? tx('turno') : tx('turni'))}
          </p>
        </>
      )}

      <div className="pf-highlights">
        <div>
          <span className="pf-label">{tx('Mano migliore')}</span>
          <strong>{bestHand ? tx(bestHand.name) : '—'}</strong>
          <small>{bestHand ? tx('Ottenuta {0} {1}', bestHand.times, bestHand.times === 1 ? tx('volta') : tx('volte')) : total > 0 && fromHistory ? tx('Apri una partita per scoprirla') : tx('Nessuna mano ancora')}</small>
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
