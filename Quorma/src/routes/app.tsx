import { redirect } from 'react-router'
import App from '../App'
import { clearSession, getSession, isAdmin } from '../lib/auth'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

// L'area di gioco: senza accesso si torna alla finestra di login.
export function clientLoader() {
  if (isAdmin()) clearSession() // gli amministratori non giocano: il backend rifiuta le loro chiamate di gioco
  if (!getSession()) throw redirect('/accedi')
  return null
}

export const meta = () =>
  pageMeta({ title: 'QUORMA', description: tx('Area di gioco di QUORMA.'), path: '/app', noindex: true })

// Per ora l'app esistente è montata così com'è: le sue schermate cambiano ancora con lo stato interno.
export default function GameApp() {
  return <App />
}
