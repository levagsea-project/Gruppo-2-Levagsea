import type { Series } from '../../data/profile'
import { formatWhen, modeLabel } from '../../lib/matches'
import ResultLabel from './ResultLabel'
import { tx } from '../../lib/i18n'

type Props = { ready: boolean; series: Series[]; onAll: () => void }

/** Riquadro a destra: le ultime 5 serie + bottone per vederle tutte. */
export default function RecentMatches({ ready, series, onAll }: Props) {
  return (
    <section className="q-tela pf-recent" aria-label={tx('Ultime serie')}>
      <div className="q-tela__in">
        <span className="pf-label">{tx('Ultime serie')}</span>
        {series.length === 0 ? (
          <p className="pf-empty pf-recent-list">{ready ? tx('Nessuna serie ancora. Quelle che giocherai compariranno qui.') : ''}</p>
        ) : (
          <ul className="pf-recent-list">
            {series.slice(0, 5).map((s) => (
              <li key={s.id}>
                <ResultLabel result={s.result} />
                <span>
                  <b>{tx('contro {0}', s.opponent)}</b>
                  <small>{modeLabel(s)} · {s.won}–{s.lost} · {formatWhen(s.finishedAt)}</small>
                </span>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="q-btn q-btn--acciaio" onClick={onAll}>
          <span className="q-btn__in">{tx('Tutte le serie')}</span>
        </button>
      </div>
    </section>
  )
}
