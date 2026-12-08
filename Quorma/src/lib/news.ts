// Le news pubblicate (GET /news, pubblico), nella lingua del sito (Accept-Language, con l'italiano di riserva).
// La Home ne mostra le ultime tre; un errore o il backend spento lasciano la lista vuota, e la card non compare.
import { useEffect, useState } from 'react'
import type { NewsItem } from '../data/news'
import { request } from './api'
import { useLang } from './i18n'

type NewsResponse = { id: string; publishedAt: string; title: string; summary?: string | null; textLocale?: string }
type Page<T> = { items: T[]; page: number; size: number; total: number }

const toItem = (n: NewsResponse): NewsItem => ({
  id: n.id,
  title: n.title,
  date: n.publishedAt,
  summary: n.summary || undefined,
  lang: n.textLocale,
})

/** Le news più recenti (al massimo `size`); si rileggono quando cambia la lingua. */
export function useNews(size = 3): NewsItem[] {
  const lang = useLang()
  const [items, setItems] = useState<NewsItem[]>([])

  useEffect(() => {
    let current = true
    request<Page<NewsResponse>>('GET', `/news?size=${size}`)
      .then((page) => current && setItems(page.items.map(toItem)))
      .catch(() => current && setItems([]))
    return () => {
      current = false
    }
  }, [lang, size])

  return items
}
