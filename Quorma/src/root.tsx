import { useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { preload } from 'react-dom'
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router'
import { tx, useLang } from './lib/i18n'
import './fonts' // caratteri dal nostro dominio, non da Google Fonts
import cinzel from '@fontsource-variable/cinzel/files/cinzel-latin-wght-normal.woff2?url'
import firaSans from '@fontsource/fira-sans/files/fira-sans-latin-400-normal.woff2?url'
import './index.css'

// I due caratteri che si vedono subito (titoli e testo) partono insieme al CSS: arrivano prima del primo disegno
// e la pagina non si ridisegna quando cambiano. Gli altri pesi si scaricano quando servono.
// Con preload() di React e non con links di React Router: React mette il <link> nella <head> una volta sola, lo
// riconosce nell'HTML pre-generato e non lo ricrea a ogni navigazione. Un <link> ricreato riscaricava il font dopo
// il caricamento, senza che nessuno lo usasse ("preloaded but not used" nella console).
const preloadFonts = () => {
  for (const href of [cinzel, firaSans]) preload(href, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' })
}

/** La cornice HTML di ogni pagina. I meta di titolo e descrizione arrivano dalle singole route. */
export function Layout({ children }: { children: ReactNode }) {
  preloadFonts()
  const lang = useLang()
  return (
    <html lang={lang === 'en' ? 'en-US' : lang}>
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="theme-color" content="#0D171D" />
        <link rel="icon" type="image/png" sizes="64x64" href="/favicon.png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  )
}

/** La radice delle route: mostra la pagina dell'indirizzo. */
export default function Root() {
  return <Outlet />
}

/** Mostrato mentre si carica una pagina non pre-generata (es. /app). */
export function HydrateFallback() {
  return null
}

// Vero durante l'idratazione (come il server), falso dopo: senza nessuna sottoscrizione, cambia solo il primo disegno.
const noSubscribe = () => () => {}
const useHydrating = () => useSyncExternalStore(noSubscribe, () => false, () => true)

/** La pagina d'errore: indirizzo sconosciuto (404) o errore imprevisto. */
export function ErrorBoundary({ error }: { error: unknown }) {
  const notFound = isRouteErrorResponse(error) && error.status === 404
  const hydrating = useHydrating()
  // Nessuna route ha un titolo per gli indirizzi sconosciuti: lo mette la pagina d'errore.
  useEffect(() => {
    document.title = `${notFound ? tx('Pagina non trovata') : tx('Errore')} · QUORMA`
  }, [notFound])
  // Un indirizzo sconosciuto riceve la pagina di ripiego, che il server ha generato vuota (HydrateFallback): il primo
  // disegno deve essere vuoto anche qui, altrimenti React segnala che HTML e client non coincidono (errore #418).
  if (hydrating) return null
  return (
    <main style={{ padding: 48, textAlign: 'center' }}>
      <h1 style={{ fontFamily: 'var(--serif)', marginBottom: 16 }}>{notFound ? tx('Pagina non trovata') : tx('Errore')}</h1>
      <p style={{ marginBottom: 24 }}>{notFound ? tx('Questa pagina non esiste.') : tx('Qualcosa è andato storto.')}</p>
      <a href="/" style={{ textDecoration: 'underline' }}>{tx('Torna alla home')}</a>
    </main>
  )
}
