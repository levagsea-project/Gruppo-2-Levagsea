import LandingPage from '../components/landing/LandingPage'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

export const meta = () =>
  pageMeta({
    title: tx('Registrati – QUORMA'),
    description: tx('Crea il tuo account QUORMA e costruisci il tuo primo mazzo.'),
    path: '/registrati',
    noindex: true,
  })

export default function Registrati() {
  return <LandingPage auth="signup" />
}
