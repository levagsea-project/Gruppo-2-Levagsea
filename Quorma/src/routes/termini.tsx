import LegalPublicPage from '../components/landing/LegalPublicPage'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

/** Titolo e descrizione della pagina per i motori di ricerca e le anteprime dei link. */
export const meta = () =>
  pageMeta({ title: tx('Termini di servizio – QUORMA'), description: tx('Termini e condizioni di servizio di QUORMA.'), path: '/termini' })

/** /termini: i termini di servizio, senza bisogno di accesso (pagina pre-generata, vedi react-router.config.ts). */
export default function TerminiPage() {
  return <LegalPublicPage kind="termini" />
}
