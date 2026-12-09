// Gli indirizzi dell'area di gioco: ogni pagina ha il suo, così Indietro, Avanti, ricaricare e i link funzionano.
//
//   /app                          Home
//   /app/gioca, /app/mazzi, ...   le pagine del menu (vedi SLUGS)
//   /app/mazzi/nuovo              Nuovo mazzo (scelta della fazione)
//   /app/mazzi/nuovo/umani        editor di un mazzo nuovo di quella fazione
//   /app/mazzi/<id>/modifica      editor di un mazzo salvato
//   /app/mazzi/<id>               Mazzo salvato
//   /app/profilo/partite          il profilo aperto su una scheda (panoramica = /app/profilo)
//   /app/gioca?modo=sfida&avversario=<nome>   Gioca aperta su una modalità (Sfida con il nome già scritto)
//   /app/scambi?amico=<nome>      Scambi aperti con un amico (dal pannello Amici)
//   /app/regole#r-7.3.1           le Regole sul capitolo di quella regola
import type { MouseEvent } from 'react'
import type { Page } from '../data/navItems'
import type { PlayModeId } from '../data/play'
import type { Tab as ProfileTab } from '../components/profile/ProfileTabs'
import type { FactionId } from '../types/deck'

/** Il prefisso di tutti gli indirizzi dell'area di gioco. */
export const APP_BASE = '/app'

// Le pagine con un indirizzo fisso, senza parametri.
const SLUGS = {
  home: '',
  gioca: 'gioca',
  mazzi: 'mazzi',
  'nuovo-mazzo': 'mazzi/nuovo',
  regole: 'regole',
  'chi-siamo': 'chi-siamo',
  faq: 'faq',
  glossario: 'glossario',
  contatti: 'contatti',
  privacy: 'privacy',
  cookie: 'cookie',
  termini: 'termini',
  sfide: 'sfide',
  collezione: 'collezione',
  buste: 'pacchetti',
  apertura: 'pacchetti/apertura',
  negozio: 'negozio',
  scambi: 'scambi',
  profilo: 'profilo',
  'modifica-profilo': 'profilo/modifica',
  altro: 'altro',
} as const satisfies Partial<Record<Page, string>>

const FACTIONS: FactionId[] = ['umani', 'artificiali']
const PROFILE_TABS: ProfileTab[] = ['panoramica', 'partite', 'carte', 'impostazioni']
const PLAY_MODES: PlayModeId[] = ['libera', 'classificata', 'stanza', 'sfida']

/** Dove si trova l'app: la pagina e i parametri che l'indirizzo porta con sé. */
export type AppRoute =
  | { page: Exclude<Page, 'editor-mazzo' | 'mazzo-salvato' | 'profilo' | 'sfide' | 'scambi' | 'gioca'> }
  | { page: 'gioca'; mode: PlayModeId | null; opponent: string | null } // null = l'ultima modalità usata
  | { page: 'editor-mazzo'; deckId: string | null; faction: FactionId | null } // faction null = la si legge dal mazzo
  | { page: 'mazzo-salvato'; deckId: string }
  | { page: 'profilo'; tab: ProfileTab }
  | { page: 'sfide' | 'scambi'; friend: string | null }

const clean = (s: string) => s.replace(/^\/+|\/+$/g, '')

/** L'indirizzo di una pagina. */
export function pathFor(route: AppRoute): string {
  const at = (rest: string) => (rest ? `${APP_BASE}/${rest}` : APP_BASE)
  switch (route.page) {
    case 'editor-mazzo':
      return route.deckId ? at(`mazzi/${encodeURIComponent(route.deckId)}/modifica`) : at(`mazzi/nuovo/${route.faction ?? 'artificiali'}`)
    case 'mazzo-salvato':
      return at(`mazzi/${encodeURIComponent(route.deckId)}`)
    case 'profilo':
      return at(route.tab === 'panoramica' ? 'profilo' : `profilo/${route.tab}`)
    case 'sfide':
    case 'scambi':
      return at(route.page) + (route.friend ? `?amico=${encodeURIComponent(route.friend)}` : '')
    case 'gioca': {
      const q = new URLSearchParams()
      if (route.mode) q.set('modo', route.mode)
      if (route.opponent) q.set('avversario', route.opponent)
      const qs = q.toString()
      return at('gioca') + (qs ? `?${qs}` : '')
    }
    default:
      return at(SLUGS[route.page])
  }
}

/** L'indirizzo di una pagina senza parametri (per i link del menu). */
export const pagePath = (page: Page): string => {
  if (page === 'profilo') return pathFor({ page, tab: 'panoramica' })
  if (page === 'sfide' || page === 'scambi') return pathFor({ page, friend: null })
  if (page === 'gioca') return pathFor({ page, mode: null, opponent: null })
  if (page === 'editor-mazzo' || page === 'mazzo-salvato') return pathFor({ page: 'mazzi' })
  return pathFor({ page })
}

/** La pagina di un indirizzo; null se l'indirizzo non esiste (si torna alla Home). */
export function routeOf(pathname: string, search = ''): AppRoute | null {
  const path = clean(pathname)
  if (path !== clean(APP_BASE) && !path.startsWith(`${clean(APP_BASE)}/`)) return null
  const rest = clean(path.slice(clean(APP_BASE).length))
  const parts = rest ? rest.split('/').map((p) => decodeURIComponent(p)) : []

  if (parts[0] === 'mazzi' && parts.length >= 2 && parts[1] !== 'nuovo') {
    if (parts.length === 2) return { page: 'mazzo-salvato', deckId: parts[1] }
    if (parts.length === 3 && parts[2] === 'modifica') return { page: 'editor-mazzo', deckId: parts[1], faction: null }
    return null
  }
  if (parts[0] === 'mazzi' && parts[1] === 'nuovo' && parts.length === 3) {
    const faction = FACTIONS.find((f) => f === parts[2])
    return faction ? { page: 'editor-mazzo', deckId: null, faction } : null
  }
  if (parts[0] === 'profilo' && parts.length === 2 && parts[1] !== 'modifica') {
    const tab = PROFILE_TABS.find((t) => t === parts[1] && t !== 'panoramica')
    return tab ? { page: 'profilo', tab } : null
  }

  const slug = parts.join('/')
  const page = (Object.keys(SLUGS) as (keyof typeof SLUGS)[]).find((p) => SLUGS[p] === slug)
  if (!page) return null
  if (page === 'profilo') return { page, tab: 'panoramica' }
  const query = new URLSearchParams(search)
  if (page === 'sfide' || page === 'scambi') return { page, friend: query.get('amico')?.trim() || null }
  if (page === 'gioca') return { page, mode: PLAY_MODES.find((m) => m === query.get('modo')) ?? null, opponent: query.get('avversario')?.trim() || null }
  return { page }
}

/**
 * Per i link dell'app (<a href>): il clic normale cambia pagina senza ricaricare,
 * Ctrl/⌘/Maiusc o il tasto centrale aprono l'indirizzo in un'altra scheda o finestra, come un link qualsiasi.
 */
export function followLink(e: MouseEvent<HTMLAnchorElement>, go: () => void) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  go()
}
