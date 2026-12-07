import { useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from 'react-router'
import { tx, useLang } from './lib/i18n'
import './index.css'

// La cornice HTML di ogni pagina. I meta di titolo e descrizione arrivano dalle singole route.
export function Layout({ children }: { children: ReactNode }) {
  const lang = useLang()
  return (
    <html lang={lang === 'en' ? 'en-US' : lang}>
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="theme-color" content="#0D171D" />
        <link rel="icon" type="image/png" sizes="64x64" href="/favicon.png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700;800&family=Cinzel+Decorative:wght@700&family=EB+Garamond:ital,wght@0,400;0,500;1,400&family=Fira+Sans:wght@400;500;600;700&display=swap"
        />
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

export default function Root() {
  return <Outlet />
}

// Mostrato mentre si carica una pagina non pre-generata (es. /app).
export function HydrateFallback() {
  return null
}

// Vero durante l'idratazione (come il server), falso dopo: senza nessuna sottoscrizione, cambia solo il primo disegno.
const noSubscribe = () => () => {}
const useHydrating = () => useSyncExternalStore(noSubscribe, () => false, () => true)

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
