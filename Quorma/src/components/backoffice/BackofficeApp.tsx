import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { MENU } from '../../data/backoffice'
import { enBackoffice } from '../../data/enBackoffice'
import { useCatalogue, type PageProps } from '../../hooks/useBackoffice'
import { cardRows, packRows, setRows } from '../../lib/admin'
import { ADMIN_LOGIN, getAdminSession } from '../../lib/adminAuth'
import { LANGS, addTranslations, setLang, tx, useLang } from '../../lib/i18n'
import { applySettings, clearAppliedSettings, loadSettings } from '../../lib/settings'
import AdminsPage from './AdminsPage'
import CardPage from './CardPage'
import CardsPage from './CardsPage'
import DraftPage from './DraftPage'
import ImportPage from './ImportPage'
import { AuditPage, ContactPage, NewsPage, PublicationsPage, StatsPage, SupportPage } from './OpsPages'
import OverviewPage from './OverviewPage'
import { PackPage, PacksPage } from './PackPages'
import { PlayerPage, PlayersPage } from './PlayersPages'
import { SetPage, SetsPage } from './SetPages'
import SimulationPage from './SimulationPage'
import { Btn, ErrorBox, Head } from './parts'
import '../../styles/landing/quorma-ds.css' // colori e materiali del design system
import '../../styles/decks.css' // semi delle carte
import '../../styles/cattedrale.css'
import '../../styles/backoffice.css'
import '../../styles/preferences.css' // per ultimo: movimento ridotto e contrasto elevato vincono su tutto

addTranslations(enBackoffice)

/**
 * Il backoffice: menu a sinistra e la pagina dell'indirizzo a destra (/backoffice/carte, /backoffice/carte/CODICE…).
 */
export default function BackofficeApp() {
  const lang = useLang()
  const navigate = useNavigate()
  const [first = '', second = ''] = (useParams()['*'] ?? '').split('/')
  const { cat, error, reload } = useCatalogue()
  const [notice, setNotice] = useState('')
  const notify = useCallback((message: string) => setNotice(message), [])

  useLayoutEffect(() => {
    applySettings(loadSettings())
    return clearAppliedSettings
  }, [])

  // Il messaggio di riuscita sparisce da solo.
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), 5000)
    return () => clearTimeout(timer)
  }, [notice])

  const logout = () => {
    // Prima si esce dalla pagina: se ci sono modifiche non salvate e si sceglie di restare, la sessione serve ancora.
    navigate(`${ADMIN_LOGIN}?esci`)
  }

  const draftCount = cat?.draft?.items.length
  const body = () => {
    if (!cat) {
      return error ? (
        <ErrorBox error={error}>
          <Btn onClick={() => void reload()}>{tx('Riprova')}</Btn>
        </ErrorBox>
      ) : (
        <p className="bo-vuoto" role="status">{tx('Carico il catalogo…')}</p>
      )
    }
    const props: PageProps = { cat, reload, notify }
    const missing = (
      <>
        <Head title={tx('Non trovato')} lead={tx('Questo elemento non esiste, o non è più nella bozza.')} />
        <Link className="bo-link" to={`/backoffice/${first}`}>{tx('Torna all’elenco')}</Link>
      </>
    )
    switch (first) {
      case '':
        return <OverviewPage {...props} />
      case 'carte': {
        if (!second) return <CardsPage {...props} />
        const row = cardRows(cat).find((r) => r.code === second)
        return row ? <CardPage key={second} {...props} row={row} /> : missing
      }
      case 'nuova-carta':
        return <CardPage key="nuova" {...props} row={null} />
      case 'set': {
        if (!second) return <SetsPage {...props} />
        const row = setRows(cat).find((r) => r.code === second)
        return row ? <SetPage key={second} {...props} row={row} /> : missing
      }
      case 'nuovo-set':
        return <SetPage key="nuovo" {...props} row={null} />
      case 'pacchetti': {
        if (!second) return <PacksPage {...props} />
        const row = packRows(cat).find((r) => r.code === second)
        return row ? <PackPage key={second} {...props} row={row} /> : missing
      }
      case 'nuovo-pacchetto':
        return <PackPage key="nuovo" {...props} row={null} />
      case 'bozza':
        return <DraftPage {...props} />
      case 'importa':
        return <ImportPage {...props} />
      case 'simulazione':
        return <SimulationPage {...props} />
      case 'amministratori':
        return <AdminsPage {...props} />
      case 'statistiche':
        return <StatsPage />
      case 'giocatori':
        return second ? <PlayerPage key={second} {...props} id={second} /> : <PlayersPage />
      case 'supporto':
        return !second || second === 'partite' ? <SupportPage tab={second ? 'partite' : 'scambi'} /> : missing
      case 'messaggi':
        return <ContactPage {...props} />
      case 'news':
        return <NewsPage {...props} />
      case 'pubblicazioni':
        return <PublicationsPage />
      case 'registro':
        return <AuditPage />
      default:
        return <Head title={tx('Pagina non trovata')} lead={tx('Scegli una sezione dal menu.')} />
    }
  }

  return (
    <div className="bo">
      <aside className="bo-navata">
        <Link className="bo-logo" to="/backoffice">
          <img src="/images/ui/logo-quorma.webp" alt="QUORMA" width={640} height={179} />
          <span>Backoffice</span>
        </Link>
        <nav className="bo-menu" aria-label={tx('Sezioni del backoffice')}>
          {MENU.map((g) => (
            <div key={g.label} className="bo-menu__gruppo">
              <span className="bo-menu__titolo">{tx(g.label)}</span>
              {g.sections.map((s) => (
                <Link key={s.path} to={`/backoffice${s.path && `/${s.path}`}`} aria-current={s.path === first || s.related?.includes(first) ? 'page' : undefined}>
                  {tx(s.label)}
                  {s.path === 'bozza' && draftCount !== undefined && (
                    <b className="bo-conto">
                      {draftCount}
                      <span className="sr-only"> {tx('elementi in bozza')}</span>
                    </b>
                  )}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="bo-piede">
          <label className="bo-lingua">
            <span>{tx('Lingua')}</span>
            <select className="bo-input" value={lang} onChange={(e) => setLang(e.target.value as typeof lang)}>
              {LANGS.map((l) => (
                <option key={l.id} value={l.id}>{l.label}</option>
              ))}
            </select>
          </label>
          <p>
            <b>{getAdminSession()?.username}</b>
            <button type="button" className="bo-link" onClick={logout}>{tx('Esci')}</button>
          </p>
        </div>
      </aside>

      <main className="bo-pagina">
        {cat && error && (
          <ErrorBox error={error}>
            <p>{tx('I dati mostrati potrebbero non essere aggiornati.')}</p>
            <Btn onClick={() => void reload()}>{tx('Riprova')}</Btn>
          </ErrorBox>
        )}
        {body()}
      </main>

      <div className="bo-avviso" role="status" aria-live="polite">{notice && <p>{notice}</p>}</div>
    </div>
  )
}
