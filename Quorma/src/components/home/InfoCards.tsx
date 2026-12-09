import type { Series } from '../../data/profile'
import type { LoadState } from '../../hooks/useDecks'
import type { Deck } from '../../types/deck'
import { useNews } from '../../lib/news'
import DefenseCard from './DefenseCard'
import NewsCard from './NewsCard'
import SeriesCard from './SeriesCard'

type Props = {
  decks: Deck[]
  decksState: LoadState
  latestSeries: Series | null
  onManageDecks: () => void
  onOpenMatches: () => void
  onPlay: () => void
}

/**
 * Le card in fondo alla Home: mazzi di difesa, ultima serie e, quando ci sono, le news.
 * È lo stesso contenuto della Home su telefono (mobile/MobileHome.tsx), impaginato per lo schermo largo.
 */
export default function InfoCards({ decks, decksState, latestSeries, onManageDecks, onOpenMatches, onPlay }: Props) {
  const news = useNews()
  return (
    <div className="info-cards">
      <DefenseCard decks={decks} state={decksState} onManage={onManageDecks} />
      <SeriesCard series={latestSeries} onOpenMatches={onOpenMatches} onPlay={onPlay} />
      {news.length > 0 && <NewsCard items={news} />}
    </div>
  )
}
