import type { Series } from '../../data/profile'
import { formatWhen, modeLabel } from '../../lib/matches'
import ResultLabel from './ResultLabel'
import { tx } from '../../lib/i18n'

type Props = { series: Series; selected: boolean; onSelect: () => void }

/** Una riga dello storico: esito della serie, avversario, modalità e punteggio, orario. */
export default function MatchRow({ series, selected, onSelect }: Props) {
  return (
    <button type="button" className="pf-match" aria-current={selected ? 'true' : undefined} onClick={onSelect}>
      <ResultLabel result={series.result} />
      <span className="pf-match-main">
        <b>
          {tx('Contro {0}', series.opponent)}
          {series.unread && <em className="pf-nuova">{tx('Nuova')}</em>}
        </b>
        <small>{modeLabel(series)} · {series.won}–{series.lost}</small>
      </span>
      <time className="pf-match-when">{formatWhen(series.finishedAt)}</time>
    </button>
  )
}
