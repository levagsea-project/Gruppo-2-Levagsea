import { resultLabel, type Series } from '../../data/profile'
import { tx } from '../../lib/i18n'
import { formatWhen, modeLabel } from '../../lib/matches'
import InfoCard, { CardButton } from './InfoCard'

type Props = {
  /** l'ultima serie giocata; null se non ne hai ancora giocate */
  series: Series | null
  /** profilo, scheda Partite */
  onOpenMatches: () => void
  onPlay: () => void
}

/** Card "Ultima serie" della Home: com'è andata l'ultima volta, la stessa che il telefono mostra sotto il mazzo. */
export default function SeriesCard({ series, onOpenMatches, onPlay }: Props) {
  if (!series) {
    return (
      <InfoCard seed="frattura" title={tx('Ultima serie')} meta={tx('Nessuna')} lead={tx('Nessuna partita giocata')}>
        <p className="info-card-body">{tx('Qui vedrai l\'esito della tua ultima serie.')}</p>
        <CardButton onClick={onPlay}>{tx('Gioca')}</CardButton>
      </InfoCard>
    )
  }

  return (
    <InfoCard seed="frattura" title={tx('Ultima serie')} meta={formatWhen(series.finishedAt)} lead={tx('contro {0}', series.opponent)}>
      <p className="serie">
        <span className={`serie__esito is-${series.result}`}>{resultLabel[series.result]}</span>
        <span className="serie__punti">{series.won}–{series.lost}</span>
        <span className="serie__modo">{modeLabel(series)}</span>
      </p>
      <CardButton onClick={onOpenMatches}>{tx('Vedi le partite')}</CardButton>
    </InfoCard>
  )
}
