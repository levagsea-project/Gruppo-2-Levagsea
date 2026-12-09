import { locale } from '../lib/i18n'

// News del gioco: le scrivono gli admin (/admin/news) e il sito le legge con GET /news (lib/news.ts, useNews).
// Finché non ce n'è nessuna, la Home non mostra la card.

/** Una news della Home. */
export type NewsItem = {
  id: string
  /** titolo breve, una riga */
  title: string
  /** data di pubblicazione in formato ISO, es. "2026-11-19" o "2026-11-19T10:00:00Z" */
  date: string
  /** una frase di riassunto (facoltativa) */
  summary?: string
  /** lingua del testo (il backend ripiega sull'italiano se manca quella chiesta) */
  lang?: string
}

/** Data per esteso: "19 novembre 2026", "November 19, 2026". Se la data non è valida si mostra com'è. */
export function formatNewsDate(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}
