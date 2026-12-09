import LegalPublicPage from '../components/landing/LegalPublicPage'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

/** Titolo e descrizione della pagina per i motori di ricerca e le anteprime dei link. */
export const meta = () =>
  pageMeta({ title: tx('Informativa sulla privacy – QUORMA'), description: tx('Come QUORMA tratta i dati personali dei giocatori.'), path: '/privacy' })

/**
 * /privacy: l'informativa sulla privacy, senza bisogno di accesso (pagina pre-generata, vedi react-router.config.ts).
 */
export default function PrivacyPage() {
  return <LegalPublicPage kind="privacy" />
}
