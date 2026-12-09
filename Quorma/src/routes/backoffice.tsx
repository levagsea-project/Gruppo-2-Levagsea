import { lazy, Suspense } from 'react'
import { redirect } from 'react-router'
import { ADMIN_LOGIN, getAdminSession } from '../lib/adminAuth'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

// Caricato a parte come l'app di gioco (routes/app.tsx): il suo CSS fuori dai <Links />, niente errore #418.
const loadBackoffice = () => import('../components/backoffice/BackofficeApp')
const BackofficeApp = lazy(loadBackoffice)

/**
 * Il backoffice: solo amministratori. Il controllo qui sceglie la pagina, i permessi veri li applica il backend (403).
 */
export async function clientLoader() {
  if (!getAdminSession()) throw redirect(ADMIN_LOGIN)
  await loadBackoffice()
  return null
}

/** Titolo e descrizione della pagina; il backoffice non va nei motori di ricerca (noindex). */
export const meta = () => pageMeta({ title: 'QUORMA – Backoffice', description: tx('Gestione del gioco QUORMA.'), path: '/backoffice', noindex: true })

/** /backoffice: la gestione del gioco, caricata a parte. */
export default function Backoffice() {
  return (
    <Suspense fallback={null}>
      <BackofficeApp />
    </Suspense>
  )
}
