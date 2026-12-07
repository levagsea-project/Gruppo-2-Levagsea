import LegalPublicPage from '../components/landing/LegalPublicPage'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

// /privacy: l'informativa sulla privacy senza bisogno di accesso (pagina pre-generata, vedi react-router.config.ts).
export const meta = () =>
  pageMeta({ title: tx('Informativa sulla privacy – QUORMA'), description: tx('Come QUORMA tratta i dati personali dei giocatori.'), path: '/privacy' })

export default function PrivacyPage() {
  return <LegalPublicPage kind="privacy" />
}
