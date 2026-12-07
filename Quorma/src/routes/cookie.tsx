import LegalPublicPage from '../components/landing/LegalPublicPage'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

// /cookie: l'informativa sui cookie senza bisogno di accesso (pagina pre-generata, vedi react-router.config.ts).
export const meta = () =>
  pageMeta({ title: tx('Informativa sui cookie – QUORMA'), description: tx('Quali cookie e archivi del browser usa QUORMA.'), path: '/cookie' })

export default function CookiePage() {
  return <LegalPublicPage kind="cookie" />
}
