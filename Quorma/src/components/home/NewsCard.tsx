import { formatNewsDate, type NewsItem } from '../../data/news'
import InfoCard, { CardButton } from './InfoCard'
import { tx } from '../../lib/i18n'

const MAX_ITEMS = 3 // nella Home bastano le ultime tre: le altre andranno nella pagina News

type Props = {
  /** da GET /news (lib/news.ts); la Home mostra la card solo se ce n'è almeno una */
  items: NewsItem[]
  /** pagina "Tutte le news": senza, il pulsante non c'è */
  onOpenAll?: () => void
}

/** Card News della Home: le ultime news con data e titolo, oppure uno stato vuoto onesto (niente date inventate). */
export default function NewsCard({ items, onOpenAll }: Props) {
  const latest = [...items].sort((a, b) => b.date.localeCompare(a.date)).slice(0, MAX_ITEMS)
  const empty = latest.length === 0

  return (
    <InfoCard
      seed="vestigio"
      title={tx('News')}
      meta={empty ? tx('Nessuna') : formatNewsDate(latest[0].date)}
      lead={empty ? tx('Ancora nessuna news') : tx('Novità del gioco')}
    >
      {empty ? (
        <p className="info-card-body">{tx('Qui troverai aggiornamenti, nuove carte e comunicazioni sul gioco.')}</p>
      ) : (
        <ul className="news">
          {latest.map((n) => (
            <li key={n.id} className="news__voce">
              <time className="news__data" dateTime={n.date}>{formatNewsDate(n.date)}</time>
              <span className="news__titolo" lang={n.lang}>{n.title}</span>
              {n.summary && <span className="news__riassunto" lang={n.lang}>{n.summary}</span>}
            </li>
          ))}
        </ul>
      )}
      {onOpenAll && <CardButton onClick={onOpenAll}>{tx('Tutte le news')}</CardButton>}
    </InfoCard>
  )
}
