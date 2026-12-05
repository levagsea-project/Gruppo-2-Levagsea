import { redirect } from 'react-router'
import BackofficeApp from '../components/backoffice/BackofficeApp'
import { ADMIN_LOGIN, getAdminSession } from '../lib/adminAuth'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

// Il backoffice: solo amministratori. Il controllo qui sceglie la pagina, i permessi veri li applica il backend (403).
export function clientLoader() {
  if (!getAdminSession()) throw redirect(ADMIN_LOGIN)
  return null
}

export const meta = () => pageMeta({ title: 'QUORMA – Backoffice', description: tx('Gestione del gioco QUORMA.'), path: '/backoffice', noindex: true })

export default function Backoffice() {
  return <BackofficeApp />
}
