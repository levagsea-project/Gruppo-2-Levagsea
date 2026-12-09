import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router'
import type { Page } from './data/navItems'
import { APP_BASE, pagePath, pathFor, routeOf, type AppRoute } from './lib/appPaths'
import { useDecks } from './hooks/useDecks'
import { useTradeAlert } from './hooks/useTradeAlert'
import { rememberDeckStats } from './hooks/useDeckStats'
import { rememberDeckCards } from './lib/deckCover'
import { usePlayStatus } from './hooks/usePlayStatus'
import { useMatchNews } from './hooks/useMatchNews'
import { useWalletSync } from './lib/balance'
import { useProfileSync } from './lib/profile'
import AwayResults from './components/layout/AwayResults'
import type { Tab as ProfileTab } from './components/profile/ProfileTabs'
import Sidebar from './components/layout/Sidebar'
import MobileTopBar from './components/mobile/MobileTopBar'
import MobileTabBar from './components/mobile/MobileTabBar'
import HomePage from './components/home/HomePage'
import { duplicateDeck, setDefenseDeck } from './lib/decks'
import { applySettings, clearAppliedSettings, loadSettings, syncSettings } from './lib/settings'
import { forgetBrowserPacks, refreshUnopened, subscribeUnopened, unopenedCount } from './lib/shop'
import type { DeckDetail, FactionId } from './types/deck'
import LeaveDialog from './components/editor/LeaveDialog'
import { useChallengeAlert } from './hooks/useChallengeAlert'
import { useFriendAlert } from './hooks/useFriendAlert'
import FriendsDrawer from './components/layout/FriendsDrawer'
import { setFriendsButton } from './lib/friendsButton'
import { useLeaveGuard } from './hooks/useLeaveGuard'
import './styles/layout.css'
import './styles/sidebar.css'
import './styles/home.css'
import './styles/ui.css'
import './styles/pages.css'
import './styles/decks.css'
import './styles/newdeck.css'
import './styles/cattedrale.css' // spazi, caratteri e titolo di pagina del design system Cattedrale
import './styles/mobile.css' // su telefono sovrascrive gli stili sopra
import './styles/cifre.css'
import './styles/preferences.css' // per ultimo: movimento ridotto e contrasto elevato vincono su tutto
import { tx, useLang } from './lib/i18n'

// Le pagine si scaricano quando servono: all'ingresso arriva solo la Home (con barra e menu), non tutta l'app.
// Subito dopo, nei momenti liberi del browser, si scaricano anche le altre: cambiare pagina resta immediato.
const pageLoaders = {
  DecksPage: () => import('./components/decks/DecksPage'),
  NewDeckPage: () => import('./components/newdeck/NewDeckPage'),
  DeckEditorPage: () => import('./components/editor/DeckEditorPage'),
  DeckSavedPage: () => import('./components/editor/DeckSavedPage'),
  RulesPage: () => import('./components/rules/RulesPage'),
  PlayPage: () => import('./components/play/PlayPage'),
  AboutPage: () => import('./components/info/AboutPage'),
  FaqPage: () => import('./components/info/FaqPage'),
  GlossaryPage: () => import('./components/info/GlossaryPage'),
  ContactsPage: () => import('./components/info/ContactsPage'),
  LegalPage: () => import('./components/info/LegalPage'),
  ProfilePage: () => import('./components/profile/ProfilePage'),
  EditProfilePage: () => import('./components/profile/EditProfilePage'),
  ChallengesPage: () => import('./components/challenges/ChallengesPage'),
  CollectionPage: () => import('./components/collection/CollectionPage'),
  PacksPage: () => import('./components/collection/PacksPage'),
  PackOpeningPage: () => import('./components/collection/PackOpeningPage'),
  ShopPage: () => import('./components/shop/ShopPage'),
  TradesPage: () => import('./components/trades/TradesPage'),
  MorePage: () => import('./components/mobile/MorePage'),
}
const DecksPage = lazy(pageLoaders.DecksPage)
const NewDeckPage = lazy(pageLoaders.NewDeckPage)
const DeckEditorPage = lazy(pageLoaders.DeckEditorPage)
const DeckSavedPage = lazy(pageLoaders.DeckSavedPage)
const RulesPage = lazy(pageLoaders.RulesPage)
const PlayPage = lazy(pageLoaders.PlayPage)
const AboutPage = lazy(pageLoaders.AboutPage)
const FaqPage = lazy(pageLoaders.FaqPage)
const GlossaryPage = lazy(pageLoaders.GlossaryPage)
const ContactsPage = lazy(pageLoaders.ContactsPage)
const LegalPage = lazy(pageLoaders.LegalPage)
const ProfilePage = lazy(pageLoaders.ProfilePage)
const EditProfilePage = lazy(pageLoaders.EditProfilePage)
const ChallengesPage = lazy(pageLoaders.ChallengesPage)
const CollectionPage = lazy(pageLoaders.CollectionPage)
const PacksPage = lazy(pageLoaders.PacksPage)
const PackOpeningPage = lazy(pageLoaders.PackOpeningPage)
const ShopPage = lazy(pageLoaders.ShopPage)
const TradesPage = lazy(pageLoaders.TradesPage)
const MorePage = lazy(pageLoaders.MorePage)

function preloadPages() {
  const all = () => Object.values(pageLoaders).forEach((load) => void load().catch(() => {})) // se non riesce, riprova all'apertura
  const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1))
  const timer = setTimeout(() => idle(all), 1500) // dopo il primo disegno e le chiamate al backend della pagina
  return () => clearTimeout(timer)
}

// Le buste da aprire viaggiano con la navigazione verso /app/pacchetti/apertura (non stanno nell'indirizzo).
type NavState = { packs?: string[]; deckName?: string } | null

// Il nome della pagina nel titolo della scheda del browser (tradotto con tx).
const PAGE_TITLES: Record<Page, string | null> = {
  home: null, gioca: 'Gioca', mazzi: 'Mazzi', 'nuovo-mazzo': 'Nuovo mazzo', 'editor-mazzo': 'Modifica mazzo', 'mazzo-salvato': 'Mazzo',
  regole: 'Regole', 'chi-siamo': 'Chi siamo', faq: 'FAQ', glossario: 'Glossario', contatti: 'Contatti', privacy: 'Privacy',
  cookie: 'Cookie', termini: 'Termini', sfide: 'Sfide', collezione: 'Collezione', buste: 'Pacchetti', apertura: 'Apertura dei pacchetti',
  negozio: 'Negozio', scambi: 'Scambi', profilo: 'Profilo', 'modifica-profilo': 'Modifica profilo', altro: 'Altro',
}

// Tutta l'app: sidebar a sinistra + la pagina scelta a destra.
// Su telefono la sidebar sparisce e al suo posto ci sono la barra in alto e le schede in basso.
// La pagina aperta è quella dell'indirizzo (lib/appPaths.ts): Indietro, Avanti, ricaricare e i link funzionano.
// Ogni pagina ha il suo <main>: il collegamento ci sposta il fuoco senza toccare l'indirizzo.
function skipToMain() {
  const main = document.querySelector<HTMLElement>('.app main')
  if (!main) return
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1')
  main.focus()
  main.scrollIntoView({ block: 'start' })
}

/**
 * L'area di gioco: barra laterale (o barre del telefono), la pagina aperta, le finestre e gli avvisi comuni.
 *
 * La pagina si legge dall'indirizzo (/app/...) e i dati di uso comune (mazzi, saldo, sfide, amici) si caricano qui.
 */
export default function App() {
  useLang() // tutto il gioco si ridisegna quando cambia la lingua, senza perdere la pagina aperta
  const location = useLocation()
  const navigate = useNavigate()
  const route = routeOf(location.pathname, location.search)
  const page: Page = route?.page ?? 'home'
  const navState = location.state as NavState
  // Il titolo della scheda: la pagina aperta, poi QUORMA (la Home è solo QUORMA).
  const tabTitle = PAGE_TITLES[page]
  useEffect(() => {
    document.title = tabTitle ? `${tx(tabTitle)} – QUORMA` : 'QUORMA'
  }, [tabTitle])
  useEffect(preloadPages, [])
  useWalletSync(page)
  useProfileSync() // nome e immagine dal backend (GET /me/profile)
  // Stanno qui così non si perdono cambiando pagina. Entrambi letti dal backend.
  const { decks, state: decksState, error: decksError, reload: reloadDecks, selected, setSelectedId, deleteDeck, markDefense } = useDecks()
  const { playStatus, playStatusFailed, reloadPlayStatus } = usePlayStatus()
  // Novità sulle partite: risultati non letti (finestra "Mentre eri via") e ultima serie (home su telefono).
  const { unread, latest, reload: reloadNews, markAllSeen } = useMatchNews()
  const [awayOpen, setAwayOpen] = useState(true) // la finestra si mostra una volta per ingresso nell'app
  // Mazzo nuovo lasciato a metà: fazione e nome scelti in "Nuovo mazzo" ('' = usa il nome proposto).
  // Tornando indietro dall'editor la pagina Nuovo mazzo li ritrova.
  const [draft, setDraft] = useState<{ faction: FactionId; name: string }>({ faction: 'artificiali', name: '' })
  // Il mazzo appena salvato, per non rileggerlo dal backend in "Mazzo salvato".
  const [saved, setSaved] = useState<DeckDetail | null>(null)
  // Mazzi eliminati in questa visita: «Indietro» può riportare al loro indirizzo, che torna ai Mazzi senza chiederli al backend
  const [deletedDecks, setDeletedDecks] = useState<ReadonlySet<string>>(() => new Set())
  const { pendingChallenges, reloadChallenges } = useChallengeAlert() // sfide ricevute in attesa (braci sul menu)
  const { pendingTrades, reloadTrades } = useTradeAlert() // proposte di scambio ricevute in attesa (braci su Scambi)
  const tradeAlert = pendingTrades > 0 ? tx('{0} {1} in attesa', pendingTrades, pendingTrades === 1 ? tx('proposta') : tx('proposte')) : undefined
  const challengeAlert = pendingChallenges > 0 ? tx('{0} {1} in attesa', pendingChallenges, pendingChallenges === 1 ? tx('sfida') : tx('sfide')) : undefined
  const packsToOpen = useSyncExternalStore(subscribeUnopened, unopenedCount) // buste comprate e ancora chiuse (sul server)
  const packAlert = packsToOpen > 0 ? tx('{0} {1} da aprire', packsToOpen, packsToOpen === 1 ? tx('pacchetto') : tx('pacchetti')) : undefined
  const packQueue = navState?.packs ?? [] // buste da aprire nella pagina Apertura
  const { reportEditor, stay, confirmLeave, finishSave, askingToLeave } = useLeaveGuard() // modifiche non salvate dell'editor
  // Pannello Amici, raggiungibile da ogni pagina. «Proponi uno scambio» apre /app/scambi?amico=<nome>,
  // «Sfidalo» apre Gioca sulla modalità Sfida con il nome già scritto (/app/gioca?modo=sfida&avversario=<nome>).
  const { friendRequests, reloadFriendRequests } = useFriendAlert()
  const [friendsOpen, setFriendsOpen] = useState(() => window.location.hash === '#amici') // /app#amici lo apre subito
  const openFriends = useCallback(() => setFriendsOpen(true), [])
  useEffect(() => setFriendsButton({ requests: friendRequests, open: friendsOpen, onOpen: openFriends }), [friendRequests, friendsOpen, openFriends])
  // Il pannello aperto resta nell'indirizzo (#amici): ricaricando la pagina si riapre. Anche dopo un cambio di pagina.
  // history.state resta quello del router: senza, Indietro e Avanti non saprebbero più dove sono.
  useEffect(() => {
    const { pathname, search, hash } = window.location
    if (friendsOpen && hash !== '#amici') history.replaceState(history.state, '', pathname + search + '#amici')
    else if (!friendsOpen && hash === '#amici') history.replaceState(history.state, '', pathname + search)
  }, [friendsOpen, location.pathname, location.search])

  // Movimento, contrasto e velocità salvati: prima del primo disegno, e solo finché si è nell'area di gioco.
  useLayoutEffect(() => {
    applySettings(loadSettings())
    return clearAppliedSettings
  }, [])
  useEffect(() => {
    void syncSettings() // poi quelle dell'account (GET /me/settings), che seguono il giocatore su ogni dispositivo
    forgetBrowserPacks() // le buste salvate nel browser dal vecchio flusso: ora stanno sul server
    void refreshUnopened().catch(() => {}) // le buste chiuse dell'account, per il segnale sulla voce Pacchetti
  }, [])

  // Arrivo su una pagina (da un link, dal menu, da Indietro o Avanti): si parte dall'alto e si rileggono i dati che cambiano.
  const arrive = (next: Page) => {
    window.scrollTo({ top: 0 }) // su telefono scorre tutta la finestra: la nuova pagina parte dall'alto
    // Il backend chiede di rileggere "posso giocare?" quando si apre la home: lo facciamo anche per Gioca e Sfide.
    if (next === 'home' || next === 'gioca' || next === 'sfide') reloadPlayStatus()
    if (next === 'home') reloadNews() // dopo una partita l'ultima serie della home cambia
    if (next === 'home' || next === 'sfide') reloadChallenges()
    if (next === 'home' || next === 'scambi') reloadTrades()
  }
  const onArrive = useEffectEvent((next: Page) => arrive(next))
  const firstPage = useRef(true)
  useEffect(() => {
    if (firstPage.current) {
      firstPage.current = false // all'ingresso nell'app i dati si leggono già da soli
      return
    }
    onArrive(page)
  }, [page])

  // Cambia pagina. Le uscite dall'editor con modifiche non salvate le ferma il router (hooks/useLeaveGuard.ts).
  // La pagina già aperta, scelta di nuovo dal menu, si rilegge senza aggiungere un passo alla cronologia.
  const openRoute = (next: AppRoute, state?: NavState) => {
    const to = pathFor(next)
    if (to === location.pathname + location.search && !state) return arrive(next.page)
    navigate(to, { state })
  }
  const open = (next: Page) => {
    const to = pagePath(next)
    if (to === location.pathname && !location.search) return arrive(next)
    navigate(to)
  }
  const tradeWith = (friend: string) => navigate(pathFor({ page: 'scambi', friend }))
  const openPlay = (mode: 'sfida' | 'stanza', opponent: string | null = null) => navigate(pathFor({ page: 'gioca', mode, opponent }))

  // Indirizzi da sistemare: uno che non esiste torna alla Home; /app#r-7.3.1 (i vecchi link «§») apre le Regole;
  // l'Apertura senza buste (ricaricata, o aperta da un link) torna ai Pacchetti;
  // l'editor di un mazzo che non c'è (eliminato, o di un altro giocatore) e il riepilogo di un mazzo eliminato tornano ai Mazzi.
  const editRoute = route?.page === 'editor-mazzo' ? route : null
  const editFaction = editRoute ? (editRoute.faction ?? decks.find((d) => d.id === editRoute.deckId)?.faction ?? null) : null
  const goneDeck = route?.page === 'mazzo-salvato' && deletedDecks.has(route.deckId)
  const lostDeck = (!!editRoute && !editFaction && decksState !== 'loading') || goneDeck
  const known = route !== null
  useEffect(() => {
    const ruleLink = location.hash.startsWith('#r-') && page !== 'regole'
    if (!known || ruleLink) navigate({ pathname: ruleLink ? pagePath('regole') : APP_BASE, hash: location.hash }, { replace: true })
    else if (page === 'apertura' && packQueue.length === 0) navigate(pagePath('buste'), { replace: true })
    else if (lostDeck) navigate(pagePath('mazzi'), { replace: true })
  }, [known, page, packQueue.length, lostDeck, location.hash, navigate])

  // Un link a una regola seguito fuori dalle Regole (#r-…): si passa alle Regole, che poi scorrono fino all'ancora.
  useEffect(() => {
    const onHash = () => {
      const { pathname, hash } = window.location
      if (hash.startsWith('#r-') && pathname.replace(/\/+$/, '') !== pagePath('regole')) navigate({ pathname: pagePath('regole'), hash }, { replace: true })
      if (hash === '#amici') setFriendsOpen(true)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [navigate])

  const openPacks = (ids: string[]) => openRoute({ page: 'apertura' }, { packs: ids })

  // Il profilo aperto direttamente sulla scheda Partite (da "Mentre eri via" e dall'ultima serie della home).
  const openMatches = () => openRoute({ page: 'profilo', tab: 'partite' })
  const profileTab: ProfileTab = route?.page === 'profilo' ? route.tab : 'panoramica'
  const tradeFriend = route?.page === 'scambi' ? route.friend : null
  const playRoute = route?.page === 'gioca' ? route : null

  const closeAway = () => {
    setAwayOpen(false)
    markAllSeen()
  }

  const openEditor = (faction: FactionId, deckId: string | null, name = '') => {
    if (!deckId) setDraft({ faction, name })
    openRoute({ page: 'editor-mazzo', deckId, faction: deckId ? null : faction })
  }

  // "Nuovo mazzo" da zero (dalla pagina Mazzi): dimentica fazione e nome di un mazzo nuovo lasciato a metà.
  const startNewDeck = () => {
    setDraft({ faction: 'artificiali', name: '' })
    open('nuovo-mazzo')
  }

  // Dopo il salvataggio: la lista dei mazzi e "posso giocare?" cambiano, il mazzo salvato diventa quello scelto.
  const onSaved = (deck: DeckDetail) => {
    rememberDeckStats(deck)
    rememberDeckCards(deck) // la copertina segue le carte nuove
    reloadDecks()
    reloadPlayStatus()
    setSelectedId(deck.id)
    setSaved(deck)
    setDraft((d) => ({ ...d, name: '' })) // il prossimo "Nuovo mazzo" propone di nuovo un nome libero
    // Il mazzo salvato prende il posto dell'editor nella cronologia: Indietro non riapre un mazzo nuovo vuoto
    finishSave(() => navigate(pathFor({ page: 'mazzo-salvato', deckId: deck.id }), { replace: !editRoute?.deckId }))
  }

  // La copia diventa il mazzo scelto, così si vede subito nel pannello.
  const copyDeck = async (deck: { id: string }) => {
    const copy = await duplicateDeck(deck.id, decks.map((d) => d.name))
    rememberDeckCards(copy)
    reloadDecks()
    reloadPlayStatus()
    setSelectedId(copy.id)
  }

  const makeDefense = async (id: string) => {
    const { faction } = await setDefenseDeck(id)
    markDefense(id, faction)
    reloadPlayStatus()
  }

  // Nome proposto per un mazzo nuovo: "Mazzo 03" se ne hai già due (il primo nome libero).
  const names = new Set(decks.map((d) => d.name.toLowerCase()))
  let n = decks.length + 1
  while (names.has(tx('mazzo {0}', String(n).padStart(2, '0')))) n++
  const defaultName = tx('Mazzo {0}', String(n).padStart(2, '0'))

  // Dopo un'eliminazione cambiano i mazzi obsoleti: si rilegge anche "posso giocare?".
  const removeDeck = async (id: string) => {
    await deleteDeck(id)
    setDeletedDecks((prev) => new Set(prev).add(id))
    reloadPlayStatus()
  }

  return (
    <div className="app">
      {/* Primo elemento della pagina per chi usa la tastiera: salta menu e barra e porta al <main> della pagina aperta */}
      <button type="button" className="app-skip" onClick={skipToMain}>{tx('Vai al contenuto')}</button>
      <Sidebar current={page} onNavigate={open} challengeAlert={challengeAlert} packAlert={packAlert} tradeAlert={tradeAlert} />
      <MobileTopBar onHome={() => open('home')} onProfile={() => open('profilo')} onFriends={() => setFriendsOpen(true)} friendRequests={friendRequests} balanceMode={page === 'negozio' ? 'always' : page === 'home' ? 'never' : 'known'} />

      {/* Mentre arriva il codice di una pagina: la pagina vuota, senza immagine (ogni pagina ha il suo sfondo) */}
      <Suspense fallback={<main className="page page--attesa" aria-busy="true" />}>
      {page === 'home' && (
        <HomePage
          decks={decks}
          lastDeck={selected}
          decksState={decksState}
          onRetryDecks={reloadDecks}
          playStatus={playStatus}
          playStatusFailed={playStatusFailed}
          onRetryPlayStatus={reloadPlayStatus}
          onNavigate={open}
          latestSeries={latest}
          onOpenMatches={openMatches}
        />
      )}

      {page === 'mazzi' && (
        <DecksPage
          decks={decks}
          state={decksState}
          error={decksError}
          onRetry={() => void reloadDecks()}
          selected={selected}
          onSelect={setSelectedId}
          onEdit={(d) => openEditor(d.faction, d.id)}
          onDuplicate={copyDeck}
          onDelete={removeDeck}
          onSetDefense={makeDefense}
          onNewDeck={startNewDeck}
          onPlay={() => open('gioca')}
        />
      )}

      {/* Tornando indietro dall'editor la pagina ritrova la fazione e il nome scelti */}
      {page === 'nuovo-mazzo' && (
        <NewDeckPage
          initialFaction={draft.faction}
          initialName={draft.name || defaultName}
          onCancel={() => open('mazzi')}
          onCreate={(f, name) => openEditor(f, null, name)}
        />
      )}

      {/* Un mazzo salvato aperto dal suo indirizzo: la fazione si legge dalla lista dei mazzi */}
      {editRoute && editFaction && (
        <DeckEditorPage
          key={editRoute.deckId ?? `nuovo-${editFaction}`}
          faction={editFaction}
          deckId={editRoute.deckId}
          defaultName={(draft.faction === editFaction && draft.name) || defaultName}
          onCancel={() => open(editRoute.deckId ? 'mazzi' : 'nuovo-mazzo')}
          onSaved={onSaved}
          onStatusChange={reportEditor}
        />
      )}
      {editRoute && !editFaction && (
        <main className="page editor-page">
          <p className="decks-avviso" role="status">{tx('Caricamento dei mazzi…')}</p>
        </main>
      )}

      {route?.page === 'mazzo-salvato' && !goneDeck && (
        <DeckSavedPage
          key={route.deckId}
          deckId={route.deckId}
          saved={saved?.id === route.deckId ? saved : null}
          onPlay={() => open('gioca')}
          onEdit={(d) => openEditor(d.faction, d.id)}
          onBack={() => open('mazzi')}
          onGone={() => navigate(pagePath('mazzi'), { replace: true })}
          decks={decks}
          onSetDefense={makeDefense}
        />
      )}

      {page === 'gioca' && (
        <PlayPage
          key={playRoute?.mode || playRoute?.opponent ? location.key : 'gioca'}
          initialMode={playRoute?.mode ?? undefined}
          initialOpponent={playRoute?.opponent ?? undefined}
          decks={decks}
          decksState={decksState}
          playStatus={playStatus}
          playStatusFailed={playStatusFailed}
          onNavigate={open}
          onOpenMatches={openMatches}
          onDecksChanged={() => {
            reloadDecks()
            reloadPlayStatus()
          }}
        />
      )}

      {page === 'sfide' && (
        <ChallengesPage
          onPlay={(mode) => openPlay(mode)}
          decks={decks}
          playStatus={playStatus}
          onNavigate={open}
          onOpenMatches={openMatches}
          onChanged={() => {
            reloadDecks()
            reloadPlayStatus()
            reloadChallenges()
          }}
        />
      )}

      {page === 'collezione' && <CollectionPage onNavigate={open} />}
      {page === 'buste' && <PacksPage onOpen={openPacks} onShop={() => open('negozio')} />}
      {page === 'apertura' && (
        <PackOpeningPage
          key={packQueue.join()}
          queue={packQueue}
          onCollection={() => open('collezione')}
          onPacks={() => open('buste')}
          onShop={() => open('negozio')}
        />
      )}
      {page === 'negozio' && <ShopPage onOpenPacks={openPacks} />}
      {page === 'scambi' && <TradesPage key={tradeFriend ? location.key : 'scambi'} startWith={tradeFriend ?? undefined} onChange={reloadTrades} />}

      {page === 'regole' && <RulesPage />}

      {page === 'chi-siamo' && <AboutPage onNavigate={open} />}
      {page === 'faq' && <FaqPage onNavigate={open} />}
      {page === 'glossario' && <GlossaryPage onNavigate={open} />}
      {page === 'contatti' && <ContactsPage onNavigate={open} />}
      {page === 'privacy' && <LegalPage kind="privacy" onNavigate={open} />}
      {page === 'cookie' && <LegalPage kind="cookie" onNavigate={open} />}
      {page === 'termini' && <LegalPage kind="termini" onNavigate={open} />}

      {page === 'profilo' && <ProfilePage tab={profileTab} onTabChange={(tab) => navigate(pathFor({ page: 'profilo', tab }), { replace: true })} onNavigate={open} />}
      {page === 'modifica-profilo' && <EditProfilePage onNavigate={open} />}

      {page === 'altro' && (
        <MorePage
          onNavigate={open}
          onOpenSettings={() => openRoute({ page: 'profilo', tab: 'impostazioni' })}
          challengeAlert={challengeAlert}
          packAlert={packAlert}
          tradeAlert={tradeAlert}
        />
      )}
      </Suspense>

      <MobileTabBar current={page} onNavigate={open} challengeAlert={challengeAlert} packAlert={packAlert} tradeAlert={tradeAlert} />

      {awayOpen && unread.length > 0 && (
        <AwayResults
          series={unread}
          onClose={closeAway}
          onOpenProfile={() => {
            closeAway()
            openMatches()
          }}
        />
      )}

      <FriendsDrawer
        open={friendsOpen}
        onClose={() => setFriendsOpen(false)}
        onTrade={tradeWith}
        onChallenge={(u) => openPlay('sfida', u)}
        onChanged={reloadFriendRequests}
      />

      {askingToLeave && <LeaveDialog onStay={stay} onLeave={confirmLeave} />}
    </div>
  )
}
