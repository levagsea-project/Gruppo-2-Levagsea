import { useCurrentPlayer } from '../../data/player'
import type { Page } from '../../data/navItems'
import { useProfile } from '../../hooks/useProfile'
import CurrencyBar from '../layout/CurrencyBar'
import PageTitle from '../layout/PageTitle'
import ProfileTabs, { tabs } from './ProfileTabs'
import type { Tab } from './ProfileTabs'
import OverviewTab from './OverviewTab'
import MatchesTab from './MatchesTab'
import CardsTab from './CardsTab'
import SettingsTab from './SettingsTab'
import '../../styles/landing/quorma-ds.css'
import '../../styles/profile.css'
import { tx } from '../../lib/i18n'

// Pagina Profilo: quattro schede (Panoramica, Partite, Carte, Impostazioni). Si apre dal riquadro del giocatore.
// Storico e statistiche vengono dal backend (GET /matches) a ogni apertura (hooks/useProfile.ts).
// La scheda aperta sta nell'indirizzo (/app/profilo/partite): la sceglie App, qui si chiede di cambiarla.
type Props = { tab: Tab; onTabChange: (tab: Tab) => void; onNavigate: (page: Page) => void }

/** La pagina Profilo: intestazione con nome e immagine, e le schede Panoramica, Partite, Carte e Impostazioni. */
export default function ProfilePage({ tab, onTabChange: setTab, onNavigate }: Props) {
  const { state, error, complete, series, overview, reload, loadDetail } = useProfile()
  const player = useCurrentPlayer()
  const subtitle = tabs.find((t) => t.id === tab)?.subtitle || player.name.toUpperCase()
  const ready = state === 'ready'

  return (
    <main className="page profile-page">
      <CurrencyBar />
      <div className="pf-head">
        <PageTitle title={tx('PROFILO')} subtitle={subtitle} />
        <ProfileTabs current={tab} onChange={setTab} />
      </div>

      {(tab === 'panoramica' || tab === 'partite') && (
        <div aria-live="polite">
          {state === 'loading' && <p className="pf-avviso">{tx('Carico le tue partite…')}</p>}
          {state === 'error' && (
            <p className="pf-avviso pf-avviso--errore" role="alert">
              {error}{' '}
              <button type="button" onClick={reload}>{tx('Riprova')}</button>
            </p>
          )}
          {ready && !complete && <p className="pf-avviso">{tx('Mostro le {0} serie più recenti.', series.length)}</p>}
        </div>
      )}

      {tab === 'panoramica' && (
        <OverviewTab
          ready={ready}
          overview={overview}
          series={series}
          onChangeTab={setTab}
          onEditProfile={() => onNavigate('modifica-profilo')}
        />
      )}
      {tab === 'partite' && <MatchesTab ready={ready} series={series} onLoadDetail={loadDetail} onPlay={() => onNavigate('gioca')} />}
      {tab === 'carte' && <CardsTab />}
      {tab === 'impostazioni' && <SettingsTab />}
    </main>
  )
}
