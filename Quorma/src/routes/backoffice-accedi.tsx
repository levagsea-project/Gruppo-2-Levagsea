import { redirect } from 'react-router'
import AdminLoginPage from '../components/backoffice/AdminLoginPage'
import { clearAdminSession, getAdminSession } from '../lib/adminAuth'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

/** Accesso al backoffice: separato da /accedi e non collegato dal sito pubblico. */
export function clientLoader({ request }: { request: Request }) {
  if (new URL(request.url).searchParams.has('esci')) clearAdminSession()
  if (getAdminSession()) throw redirect('/backoffice')
  return null
}

/** Titolo e descrizione della pagina; il backoffice non va nei motori di ricerca (noindex). */
export const meta = () => pageMeta({ title: 'QUORMA – Backoffice', description: tx('Gestione del gioco QUORMA.'), path: '/backoffice/accedi', noindex: true })

/** /backoffice/accedi: l'accesso degli amministratori. */
export default function BackofficeAccedi() {
  return <AdminLoginPage />
}
