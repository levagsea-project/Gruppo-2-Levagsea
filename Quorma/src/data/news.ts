import { locale } from '../lib/i18n'

// News del gioco. Il backend non ha ancora una chiamata per le news: la lista è vuota e la card
// mostra lo stato vuoto. Quando arriverà (es. GET /news), basta riempire questa lista con lo stesso formato,
// oppure sostituirla con un hook che la legge dal backend: NewsCard non cambia.

export type NewsItem = {
  id: string
  title: string // titolo breve, una riga
  date: string // data di pubblicazione in formato ISO, es. "2026-11-19"
  summary?: string // una frase di riassunto (facoltativa)
}

export const news: NewsItem[] = []

// Data per esteso: "19 novembre 2026", "November 19, 2026". Se la data non è valida si mostra com'è.
export function formatNewsDate(iso: string) {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric' }).format(d)
}
