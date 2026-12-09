import LandingPage from '../components/landing/LandingPage'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

/** Titolo e descrizione della pagina per i motori di ricerca e le anteprime dei link. */
export const meta = () =>
  pageMeta({
    title: tx('Accedi – QUORMA'),
    description: tx('Accedi al tuo account QUORMA per costruire i tuoi mazzi e giocare.'),
    path: '/accedi',
    noindex: true,
  })

/** /accedi: la landing con la finestra di accesso aperta. */
export default function Accedi() {
  return <LandingPage auth="login" />
}
