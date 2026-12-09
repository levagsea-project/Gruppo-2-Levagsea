import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import type { Page } from '../../data/navItems'
import { footerLinks } from '../../data/navItems'
import { useCurrentPlayer } from '../../data/player'
import { clearSession } from '../../lib/auth'
import NavIcon from '../layout/NavIcon'
import Arch from './Arch'
import MobileRow from './MobileRow'
import { tx } from '../../lib/i18n'
import { getGlossary } from '../../lib/rules'

// Un gruppo dell'elenco: titoletto + riquadro con le righe.
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-gruppo" aria-label={title}>
      <span className="mb-etichetta">{title}</span>
      <div className="q-tela">
        <div className="q-tela__in mb-lista">{children}</div>
      </div>
    </section>
  )
}

const ProfileIcon = () => (
  <svg className="q-navata__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
  </svg>
)
const SettingsIcon = () => (
  <svg className="q-navata__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </svg>
)

/** Pagina "Altro" (solo telefono): tutte le sezioni che non stanno nella barra in basso. */
export default function MorePage({ onNavigate, onOpenSettings, challengeAlert, packAlert, tradeAlert }: { onNavigate: (page: Page) => void; onOpenSettings: () => void; challengeAlert?: string; packAlert?: string; tradeAlert?: string }) {
  const navigate = useNavigate()
  const player = useCurrentPlayer()
  // la versione del regolamento la dice il backend (GET /glossary, più leggero di /ruleset); finché non arriva, niente numero
  const [version, setVersion] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    getGlossary().then((g) => current && setVersion(g.rulesetVersion), () => {})
    return () => {
      current = false
    }
  }, [])

  const logout = () => {
    clearSession()
    navigate('/')
  }

  return (
    <main className="page more-page">
      <div className="mb-targa">
        <h1>{tx('Altro')}</h1>
        <span>{tx('Tutte le sezioni')}</span>
      </div>

      <Group title={tx('Gioco')}>
        <MobileRow title={tx('Scambi')} detail={tradeAlert ?? tx('Scambia i doppioni con altri giocatori')} icon={<Arch alert={!!tradeAlert}><NavIcon name="scambi" /></Arch>} onClick={() => onNavigate('scambi')} />
        <MobileRow title={tx('Sfide')} detail={challengeAlert ?? tx('Sfida gli altri giocatori')} icon={<Arch alert={!!challengeAlert}><NavIcon name="sfide" /></Arch>} onClick={() => onNavigate('sfide')} />
        <MobileRow title={tx('Negozio')} detail={tx('Pacchetti')} icon={<Arch><NavIcon name="negozio" /></Arch>} onClick={() => onNavigate('negozio')} />
        <MobileRow title={tx('Pacchetti')} detail={packAlert ?? tx('Apri i pacchetti comprati')} icon={<Arch alert={!!packAlert}><NavIcon name="buste" /></Arch>} onClick={() => onNavigate('buste')} />
        <MobileRow
          title={tx('Regole')}
          detail={version ? tx('Regolamento base · v{0}', version) : tx('Regolamento base')}
          icon={<Arch><NavIcon name="regole" /></Arch>}
          onClick={() => onNavigate('regole')}
        />
      </Group>

      <Group title="Account">
        <MobileRow title={tx('Profilo')} detail={player.name} icon={<Arch><ProfileIcon /></Arch>} onClick={() => onNavigate('profilo')} />
        <MobileRow title={tx('Impostazioni')} detail={tx('Account, partita, lingua')} icon={<Arch><SettingsIcon /></Arch>} onClick={onOpenSettings} />
      </Group>

      <Group title={tx('Informazioni')}>
        {footerLinks.info.map((link) => (
          <MobileRow key={link.page} title={link.label} onClick={() => onNavigate(link.page)} />
        ))}
      </Group>

      <Group title={tx('Note legali')}>
        {footerLinks.legal.map((link) => (
          <MobileRow key={link.page} title={link.label} onClick={() => onNavigate(link.page)} />
        ))}
      </Group>

      <div className="mb-esci">
        <button type="button" className="q-btn q-btn--acciaio" onClick={logout}>
          <span className="q-btn__in">{tx('Esci')}</span>
        </button>
        <span>© 2026 QUORMA</span>
      </div>
    </main>
  )
}
