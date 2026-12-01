import type { NewsItem } from '../../data/news'
import InfoCard, { CardButton } from './InfoCard'
import { tx, locale } from '../../lib/i18n'

const MAX_ITEMS = 3 // nella Home bastano le ultime tre: le altre andranno nella pagina News

// Data per esteso: "19 novembre 2026", "November 19, 2026". Se la data non è valida si mostra com'è.
function formatDate(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}

type Props = {
  items: NewsItem[] // dalla più recente; vuota finché il backend non fornisce le news
  onOpenAll?: () => void // pagina "Tutte le news": senza, il pulsante non c'è
}

// Card News della Home: le ultime news con data e titolo, oppure uno stato vuoto onesto (niente date inventate).
export default function NewsCard({ items, onOpenAll }: Props) {
  const latest = [...items].sort((a, b) => b.date.localeCompare(a.date)).slice(0, MAX_ITEMS)
  const empty = latest.length === 0

  return (
    <InfoCard
      seed="vestigio"
      title={tx('News')}
      meta={empty ? tx('Nessuna') : formatDate(latest[0].date)}
      lead={empty ? tx('Ancora nessuna news') : tx('Novità del gioco')}
    >
      {empty ? (
        <p className="info-card-body">{tx('Qui troverai aggiornamenti, nuove carte e comunicazioni sul gioco.')}</p>
      ) : (
        <ul className="news">
          {latest.map((n) => (
            <li key={n.id} className="news__voce">
              <time className="news__data" dateTime={n.date}>{formatDate(n.date)}</time>
              <span className="news__titolo">{n.title}</span>
              {n.summary && <span className="news__riassunto">{n.summary}</span>}
            </li>
          ))}
        </ul>
      )}
      {onOpenAll && <CardButton onClick={onOpenAll}>{tx('Tutte le news')}</CardButton>}
    </InfoCard>
  )
}
