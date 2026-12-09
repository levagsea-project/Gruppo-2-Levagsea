import LandingPage from '../components/landing/LandingPage'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

/** Titolo e descrizione della pagina per i motori di ricerca e le anteprime dei link. */
export const meta = () =>
  pageMeta({
    title: tx('Registrati – QUORMA'),
    description: tx('Crea il tuo account QUORMA e costruisci il tuo primo mazzo.'),
    path: '/registrati',
    noindex: true,
  })

/** /registrati: la landing con la finestra di registrazione aperta. */
export default function Registrati() {
  return <LandingPage auth="signup" />
}
