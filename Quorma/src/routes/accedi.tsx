import LandingPage from '../components/landing/LandingPage'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

export const meta = () =>
  pageMeta({
    title: tx('Accedi – QUORMA'),
    description: tx('Accedi al tuo account QUORMA per costruire i tuoi mazzi e giocare.'),
    path: '/accedi',
    noindex: true,
  })

export default function Accedi() {
  return <LandingPage auth="login" />
}
