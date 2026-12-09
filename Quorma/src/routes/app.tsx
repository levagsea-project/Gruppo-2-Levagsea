import { lazy, Suspense } from 'react'
import { redirect } from 'react-router'
import { clearSession, getSession, isAdmin } from '../lib/auth'
import { pageMeta } from '../lib/site'
import { tx } from '../lib/i18n'

// L'app si carica a parte, non come parte della route: così il suo CSS non entra nei <Links /> della pagina.
// /app non è pre-generata e il browser riceve la pagina di ripiego, che ha solo il CSS della radice: se durante
// l'idratazione <Links /> aggiungesse quello dell'app, la <head> non coinciderebbe più con l'HTML (errore React #418).
const loadApp = () => import('../App')
const App = lazy(loadApp)

/** L'area di gioco: senza accesso si torna alla finestra di login. */
export async function clientLoader() {
  if (isAdmin()) clearSession() // gli amministratori non giocano: il backend rifiuta le loro chiamate di gioco
  if (!getSession()) throw redirect('/accedi')
  await loadApp() // codice e CSS dell'app arrivano prima del primo disegno
  return null
}

/** Titolo e descrizione della pagina; l'area di gioco non va nei motori di ricerca (noindex). */
export const meta = () =>
  pageMeta({ title: 'QUORMA', description: tx('Area di gioco di QUORMA.'), path: '/app', noindex: true })

/** Per ora l'app esistente è montata così com'è: le sue schermate cambiano ancora con lo stato interno. */
export default function GameApp() {
  return (
    <Suspense fallback={null}>
      <App />
    </Suspense>
  )
}
