import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { Page } from './data/navItems'
import { useDecks } from './hooks/useDecks'
import { useTradeAlert } from './hooks/useTradeAlert'
import { rememberDeckStats } from './hooks/useDeckStats'
import { usePlayStatus } from './hooks/usePlayStatus'
import { useMatchNews } from './hooks/useMatchNews'
import { useWalletSync } from './lib/balance'
import { useProfileSync } from './lib/profile'
import AwayResults from './components/layout/AwayResults'
import type { Tab as ProfileTab } from './components/profile/ProfileTabs'
import Sidebar from './components/layout/Sidebar'
import MobileTopBar from './components/mobile/MobileTopBar'
import MobileTabBar from './components/mobile/MobileTabBar'
import MorePage from './components/mobile/MorePage'
import HomePage from './components/home/HomePage'
import DecksPage from './components/decks/DecksPage'
import NewDeckPage from './components/newdeck/NewDeckPage'
import DeckEditorPage from './components/editor/DeckEditorPage'
import DeckSavedPage from './components/editor/DeckSavedPage'
import { duplicateDeck, setDefenseDeck } from './lib/decks'
import { applySettings, clearAppliedSettings, loadSettings, syncSettings } from './lib/settings'
import { forgetBrowserPacks, refreshUnopened, subscribeUnopened, unopenedCount } from './lib/shop'
import type { DeckDetail, FactionId } from './types/deck'
import RulesPage from './components/rules/RulesPage'
import PlayPage from './components/play/PlayPage'
import AboutPage from './components/info/AboutPage'
import FaqPage from './components/info/FaqPage'
import GlossaryPage from './components/info/GlossaryPage'
import ContactsPage from './components/info/ContactsPage'
import LegalPage from './components/info/LegalPage'
import ProfilePage from './components/profile/ProfilePage'
import EditProfilePage from './components/profile/EditProfilePage'
import ChallengesPage from './components/challenges/ChallengesPage'
import CollectionPage from './components/collection/CollectionPage'
import PacksPage from './components/collection/PacksPage'
import PackOpeningPage from './components/collection/PackOpeningPage'
import ShopPage from './components/shop/ShopPage'
import TradesPage from './components/trades/TradesPage'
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

// Un indirizzo che porta a una regola: /app#r-7.3.1 (i link «§») oppure /app/regole.
const isRuleAnchor = () => window.location.hash.startsWith('#r-') || window.location.pathname.replace(/\/+$/, '').endsWith('/regole')

// Tutta l'app: sidebar a sinistra + la pagina scelta a destra.
// Su telefono la sidebar sparisce e al suo posto ci sono la barra in alto e le schede in basso.
export default function App() {
  useLang() // tutto il gioco si ridisegna quando cambia la lingua, senza perdere la pagina aperta
  // Pagina aperta ora. Un indirizzo con l'ancora di una regola (/app/regole#r-7.3.1, /app#r-7.3.1: i link «§») apre le Regole.
  const [page, setPage] = useState<Page>(() => (isRuleAnchor() ? 'regole' : 'home'))
  useWalletSync(page)
  useProfileSync() // nome e immagine dal backend (GET /me/profile)
  // Stanno qui così non si perdono cambiando pagina. Entrambi letti dal backend.
  const { decks, state: decksState, error: decksError, reload: reloadDecks, selected, setSelectedId, deleteDeck, markDefense } = useDecks()
  const { playStatus, playStatusFailed, reloadPlayStatus } = usePlayStatus()
  // Novità sulle partite: risultati non letti (finestra "Mentre eri via") e ultima serie (home su telefono).
  const { unread, latest, reload: reloadNews, markAllSeen } = useMatchNews()
  const [awayOpen, setAwayOpen] = useState(true) // la finestra si mostra una volta per ingresso nell'app
  const [profileTab, setProfileTab] = useState<ProfileTab>('panoramica') // scheda con cui si apre il profilo
  // Mazzo in lavorazione nell'editor (deckId null = nuovo) e mazzo mostrato in "Mazzo salvato".
  // name: il nome scelto in "Nuovo mazzo" per un mazzo nuovo ('' = usa quello proposto)
  const [editing, setEditing] = useState<{ faction: FactionId; deckId: string | null; name: string }>({ faction: 'artificiali', deckId: null, name: '' })
  const [saved, setSaved] = useState<{ id: string; deck: DeckDetail | null } | null>(null)
  const { pendingChallenges, reloadChallenges } = useChallengeAlert() // sfide ricevute in attesa (braci sul menu)
  const { pendingTrades, reloadTrades } = useTradeAlert() // proposte di scambio ricevute in attesa (braci su Scambi)
  const tradeAlert = pendingTrades > 0 ? tx('{0} {1} in attesa', pendingTrades, pendingTrades === 1 ? tx('proposta') : tx('proposte')) : undefined
  const challengeAlert = pendingChallenges > 0 ? tx('{0} {1} in attesa', pendingChallenges, pendingChallenges === 1 ? tx('sfida') : tx('sfide')) : undefined
  const packsToOpen = useSyncExternalStore(subscribeUnopened, unopenedCount) // buste comprate e ancora chiuse (sul server)
  const packAlert = packsToOpen > 0 ? tx('{0} {1} da aprire', packsToOpen, packsToOpen === 1 ? tx('pacchetto') : tx('pacchetti')) : undefined
  const [packQueue, setPackQueue] = useState<string[]>([]) // buste da aprire nella pagina Apertura
  const { reportEditor, leave, stay, confirmLeave, finishSave, askingToLeave } = useLeaveGuard() // modifiche non salvate dell'editor
  // Pannello Amici, raggiungibile da ogni pagina. intent: l'amico con cui aprire Scambi o Sfide (seq rimonta la pagina).
  const { friendRequests, reloadFriendRequests } = useFriendAlert()
  const [friendsOpen, setFriendsOpen] = useState(() => window.location.hash === '#amici') // /app#amici lo apre subito
  const openFriends = useCallback(() => setFriendsOpen(true), [])
  useEffect(() => setFriendsButton({ requests: friendRequests, open: friendsOpen, onOpen: openFriends }), [friendRequests, friendsOpen, openFriends])
  // Il pannello aperto resta nell'indirizzo (#amici): ricaricando la pagina si riapre.
  useEffect(() => {
    const { pathname, search, hash } = window.location
    if (friendsOpen && hash !== '#amici') history.replaceState(history.state, '', pathname + search + '#amici')
    else if (!friendsOpen && hash === '#amici') history.replaceState(history.state, '', pathname + search)
  }, [friendsOpen])
  const [intent, setIntent] = useState<{ page: 'scambi' | 'sfide'; friend: string; seq: number } | null>(null)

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

  const open = (next: Page) => {
    setPage(next)
    window.scrollTo({ top: 0 }) // su telefono scorre tutta la finestra: la nuova pagina parte dall'alto
    // Il backend chiede di rileggere "posso giocare?" quando si apre la home: lo facciamo anche per Gioca e Sfide.
    if (next === 'home' || next === 'gioca' || next === 'sfide') reloadPlayStatus()
    if (next === 'home') reloadNews() // dopo una partita l'ultima serie della home cambia
    if (next === 'home' || next === 'sfide') reloadChallenges()
    if (next === 'home' || next === 'scambi') reloadTrades()
    if (next === 'profilo') setProfileTab('panoramica')
  }

  // Per i comandi sempre visibili (menu, barra in alto, schede): dall'editor chiedono conferma se ci sono modifiche.
  const go = (next: Page) => leave(() => open(next))
  const withFriend = (next: 'scambi' | 'sfide', friend: string) =>
    leave(() => {
      setIntent((i) => ({ page: next, friend, seq: (i?.seq ?? 0) + 1 }))
      open(next)
    })
  const friendFor = (p: 'scambi' | 'sfide') => (intent?.page === p ? intent : null)

  // Un link a una regola seguito dentro l'app (#r-…): si passa alle Regole, che poi scorrono fino all'ancora.
  const current = useRef({ go, page })
  current.current = { go, page }
  useEffect(() => {
    const onHash = () => {
      if (window.location.hash.startsWith('#r-') && current.current.page !== 'regole') current.current.go('regole')
      if (window.location.hash === '#amici') setFriendsOpen(true)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const openPacks = (ids: string[]) => {
    setPackQueue(ids)
    open('apertura')
  }

  // Il profilo aperto direttamente sulla scheda Partite (da "Mentre eri via" e dall'ultima serie della home).
  const openMatches = () => {
    open('profilo')
    setProfileTab('partite')
  }

  const closeAway = () => {
    setAwayOpen(false)
    markAllSeen()
  }

  const openEditor = (faction: FactionId, deckId: string | null, name = '') => {
    setEditing({ faction, deckId, name })
    open('editor-mazzo')
  }

  // "Nuovo mazzo" da zero (dalla pagina Mazzi): dimentica fazione e nome di un mazzo nuovo lasciato a metà.
  const startNewDeck = () => {
    setEditing({ faction: 'artificiali', deckId: null, name: '' })
    open('nuovo-mazzo')
  }

  // Dopo il salvataggio: la lista dei mazzi e "posso giocare?" cambiano, il mazzo salvato diventa quello scelto.
  const onSaved = (deck: DeckDetail) => {
    rememberDeckStats(deck)
    reloadDecks()
    reloadPlayStatus()
    setSelectedId(deck.id)
    setSaved({ id: deck.id, deck })
    setEditing((e) => ({ ...e, name: '' })) // il prossimo "Nuovo mazzo" propone di nuovo un nome libero
    finishSave(() => open('mazzo-salvato'))
  }

  // La copia diventa il mazzo scelto, così si vede subito nel pannello.
  const copyDeck = async (deck: { id: string }) => {
    const copy = await duplicateDeck(deck.id, decks.map((d) => d.name))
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
    reloadPlayStatus()
  }

  return (
    <div className="app">
      <Sidebar current={page} onNavigate={go} challengeAlert={challengeAlert} packAlert={packAlert} tradeAlert={tradeAlert} />
      <MobileTopBar onHome={() => go('home')} onProfile={() => go('profilo')} onFriends={() => setFriendsOpen(true)} friendRequests={friendRequests} balanceMode={page === 'negozio' ? 'always' : page === 'home' ? 'never' : 'known'} />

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
          initialFaction={editing.deckId ? 'artificiali' : editing.faction}
          initialName={(!editing.deckId && editing.name) || defaultName}
          onCancel={() => open('mazzi')}
          onCreate={(f, name) => openEditor(f, null, name)}
        />
      )}

      {page === 'editor-mazzo' && (
        <DeckEditorPage
          key={editing.deckId ?? `nuovo-${editing.faction}`}
          faction={editing.faction}
          deckId={editing.deckId}
          defaultName={editing.name || defaultName}
          onCancel={() => go(editing.deckId ? 'mazzi' : 'nuovo-mazzo')}
          onSaved={onSaved}
          onStatusChange={reportEditor}
        />
      )}

      {page === 'mazzo-salvato' && saved && (
        <DeckSavedPage
          key={saved.id}
          deckId={saved.id}
          saved={saved.deck}
          onPlay={() => open('gioca')}
          onEdit={(d) => openEditor(d.faction, d.id)}
          onBack={() => open('mazzi')}
          decks={decks}
          onSetDefense={makeDefense}
        />
      )}

      {page === 'gioca' && (
        <PlayPage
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
          key={friendFor('sfide')?.seq ?? 0}
          opponent={friendFor('sfide')?.friend}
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
      {page === 'buste' && <PacksPage onOpen={openPacks} onShop={() => open('negozio')} onCollection={() => open('collezione')} />}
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
      {page === 'scambi' && <TradesPage key={friendFor('scambi')?.seq ?? 0} startWith={friendFor('scambi')?.friend} onChange={reloadTrades} />}

      {page === 'regole' && <RulesPage />}

      {page === 'chi-siamo' && <AboutPage onNavigate={open} />}
      {page === 'faq' && <FaqPage onNavigate={open} />}
      {page === 'glossario' && <GlossaryPage onNavigate={open} />}
      {page === 'contatti' && <ContactsPage onNavigate={open} />}
      {page === 'privacy' && <LegalPage kind="privacy" onNavigate={open} />}
      {page === 'cookie' && <LegalPage kind="cookie" onNavigate={open} />}
      {page === 'termini' && <LegalPage kind="termini" onNavigate={open} />}

      {page === 'profilo' && <ProfilePage key={profileTab} initialTab={profileTab} onNavigate={open} />}
      {page === 'modifica-profilo' && <EditProfilePage onNavigate={open} />}

      {page === 'altro' && (
        <MorePage
          onNavigate={open}
          onOpenSettings={() => {
            open('profilo')
            setProfileTab('impostazioni')
          }}
          challengeAlert={challengeAlert}
          packAlert={packAlert}
          tradeAlert={tradeAlert}
        />
      )}

      <MobileTabBar current={page} onNavigate={go} challengeAlert={challengeAlert} packAlert={packAlert} tradeAlert={tradeAlert} />

      {awayOpen && unread.length > 0 && (
        <AwayResults
          series={unread}
          onClose={closeAway}
          onOpenProfile={() => {
            closeAway()
            leave(openMatches)
          }}
        />
      )}

      <FriendsDrawer
        open={friendsOpen}
        onClose={() => setFriendsOpen(false)}
        onTrade={(u) => withFriend('scambi', u)}
        onChallenge={(u) => withFriend('sfide', u)}
        onChanged={reloadFriendRequests}
      />

      {askingToLeave && <LeaveDialog onStay={stay} onLeave={confirmLeave} />}
    </div>
  )
}
