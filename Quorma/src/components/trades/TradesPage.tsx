import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, GENERIC } from '../../lib/api'
import { getSession, isDemoSession } from '../../lib/auth'
import { getCollection } from '../../lib/cards'
import { getDeck, listDecks } from '../../lib/decks'
import { tx } from '../../lib/i18n'
import {
  backendTrades, cardsIGet, cardsIGive, otherPlayer, tabOf, tradeError, when,
  type Friend, type FriendRequests, type Player, type Trade,
} from '../../lib/trades'
import type { OwnedCard } from '../../types/deck'
import CurrencyBar from '../layout/CurrencyBar'
import PageTitle from '../layout/PageTitle'
import FriendsPanel, { type FriendPacts } from './FriendsPanel'
import PactComposer, { type Draft } from './PactComposer'
import PactTable, { type Ceremony } from './PactTable'
import PactThread from './PactThread'
import { markOf, stateOf } from './pactMarks'
import '../../styles/collection.css'
import '../../styles/challenges.css' // campo di testo e riquadro dell'esito, come in Sfide
import '../../styles/trades.css'
import '../../styles/patto.css'

// Scambi come Patti di Vincolo (lore: il seme Vincolo è alleanza e solidarietà). Tutto parte dall'amico:
// a sinistra la lista amici, ognuno con lo stato dei patti aperti; scelto un amico, a destra il filo dei patti con lui
// (aperti, poi conclusi, e «Nuovo patto») e sotto il tavolo con il patto scelto o quello da comporre.
// Accettando un patto parte la cerimonia del sigillo (PactTable).

type Source = 'caricamento' | 'backend' | 'errore'
const PAGE = 100 // patti per richiesta al backend (il massimo che accetta)

// Patti che ho offerto e che l'amico ha sigillato mentre non c'ero: la cerimonia si vede una volta, al rientro.
// Il primo ingresso segna come visti quelli che ci sono già (sono storia, non novità).
const seenKey = () => `quorma.patti.visti.${getSession()?.username ?? ''}`
function loadSeen(): Set<string> | null {
  try {
    const raw = localStorage.getItem(seenKey())
    return raw ? new Set(JSON.parse(raw) as string[]) : null
  } catch {
    return null
  }
}
function saveSeen(ids: Iterable<string>) {
  try {
    localStorage.setItem(seenKey(), JSON.stringify([...ids].slice(-200)))
  } catch {
    /* senza memoria del browser la cerimonia al rientro semplicemente non c'è */
  }
}

// Ordine dei patti con un amico: prima quelli che aspettano te, poi quelli che aspettano lui, poi i conclusi dal più recente.
const RANK = { arrivo: 0, inviate: 1, concluse: 2 } as const
const byRelevance = (a: Trade, b: Trade) =>
  RANK[tabOf(a)] - RANK[tabOf(b)] || (b.resolvedAt ?? b.createdAt).localeCompare(a.resolvedAt ?? a.createdAt)

// onChange: dopo ogni azione e lettura, così le braci sulla voce Scambi seguono i patti in attesa.
// startWith: arrivando dal pannello Amici («Proponi uno scambio») si apre subito un patto nuovo con quell'amico.
export default function TradesPage({ onChange, startWith }: { onChange?: () => void; startWith?: string } = {}) {
  const demoSession = isDemoSession()
  const [source, setSource] = useState<Source>('caricamento')
  const api = backendTrades
  const [loadError, setLoadError] = useState('')
  const [mine, setMine] = useState<OwnedCard[]>([])
  const [defense, setDefense] = useState<Set<string>>(new Set()) // carte dei mazzi di difesa: non si scambiano
  const [friends, setFriends] = useState<Friend[]>([])
  const [requests, setRequests] = useState<FriendRequests>({ received: [], sent: [] })
  const [blocked, setBlocked] = useState<Player[]>([])
  const [trades, setTrades] = useState<Trade[]>([])
  const [older, setOlder] = useState<Trade[]>([]) // patti delle pagine dopo la prima (solo se si chiedono i più vecchi)
  const [nextPage, setNextPage] = useState(1)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [friend, setFriend] = useState<string | null>(null) // l'amico scelto nella lista
  const [focus, setFocus] = useState<string | null>(null) // il patto sul tavolo
  const [draft, setDraft] = useState<Draft | null>(null) // patto in composizione: occupa il tavolo
  const [ceremony, setCeremony] = useState<Ceremony | null>(null)
  const [freshCards, setFreshCards] = useState<Set<string>>(new Set()) // cardId ricevuti col patto e prima assenti
  const [offered, setOffered] = useState<string | null>(null) // patto appena offerto: il simbolo si traccia una volta
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState<{ text: string; error?: boolean; open?: string } | null>(null) // open: patto da aprire dall'avviso
  const tableRef = useRef<HTMLDivElement>(null)

  // Amici, richieste, bloccati e patti: si rileggono dopo ogni azione.
  const refresh = useCallback(async () => {
    const [f, r, b, t] = await Promise.all([api.listFriends(), api.listFriendRequests(), api.listBlocks(), api.listTrades()])
    setFriends(f)
    setRequests(r)
    setBlocked(b)
    setTrades(t)
    onChange?.()
    return t
  }, [api, onChange])

  // La collezione (e quali carte sono in difesa): all'apertura e dopo un patto sigillato.
  const loadCollection = useCallback(async () => {
    const [col, decks] = await Promise.all([getCollection(), listDecks()])
    setMine(col.cards)
    const details = await Promise.all(decks.filter((d) => d.defense).map((d) => getDeck(d.id)))
    setDefense(new Set(details.flatMap((d) => d.cardList.map((c) => c.instanceId))))
    return col.cards
  }, [])

  const load = useCallback(async () => {
    try {
      const [, list] = await Promise.all([loadCollection(), refresh()])
      setSource('backend')
      if (startWith) return // il patto nuovo lo apre l'effetto qui sotto, quando gli amici sono letti

      // Al rientro: un patto offerto da me e sigillato dall'amico che non ho ancora visto si apre con la cerimonia.
      const sealed = list.filter((t) => t.status === 'ACCEPTED' && t.myRole === 'PROPOSER')
      const seen = loadSeen()
      const unseen = seen ? sealed.filter((t) => !seen.has(t.id)) : []
      saveSeen(new Set([...(seen ?? []), ...sealed.map((t) => t.id)]))
      const latest = unseen.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0]
      if (latest) {
        const other = otherPlayer(latest)
        setFriend(other.username)
        setFocus(latest.id)
        setCeremony({ key: latest.id, given: cardsIGive(latest), got: cardsIGet(latest), before: [tx('Tu dai'), tx('{0} dà', other.displayName)] })
        setNotice({ text: unseen.length === 1 ? tx('{0} ha sigillato il tuo patto mentre eri via.', other.displayName) : tx('Mentre eri via sono stati sigillati {0} tuoi patti.', unseen.length) })
        return
      }
      // Altrimenti si apre l'amico che aspetta una tua risposta, se c'è.
      const waiting = list.find((t) => tabOf(t) === 'arrivo')
      if (waiting) {
        setFriend(otherPlayer(waiting).username)
        setFocus(waiting.id)
      }
    } catch (err) {
      setLoadError(err instanceof ApiError ? tradeError(err) : GENERIC)
      setSource('errore')
    }
  }, [loadCollection, refresh, startWith])

  useEffect(() => {
    if (!demoSession) void load()
  }, [demoSession, load])

  // Mentre la pagina è aperta i patti si rileggono ogni 20 secondi: un patto nuovo, o uno dei tuoi appena sigillato,
  // arriva con un avviso e il pulsante «Apri» (senza togliere dal tavolo quello che stai guardando o componendo).
  const tradesNow = useRef(trades)
  tradesNow.current = trades
  const busyNow = useRef(busy)
  busyNow.current = busy
  useEffect(() => {
    if (demoSession || source !== 'backend') return
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== 'visible' || busyNow.current) return
      const before = new Map(tradesNow.current.map((t) => [t.id, t.status]))
      const list = await refresh().catch(() => null)
      if (!list) return
      const incoming = list.filter((t) => tabOf(t) === 'arrivo' && !before.has(t.id))
      const sealed = list.filter((t) => t.myRole === 'PROPOSER' && t.status === 'ACCEPTED' && before.get(t.id) === 'PENDING')
      if (incoming.length) {
        const text = incoming.length === 1 ? tx('{0} ti ha offerto un nuovo patto.', otherPlayer(incoming[0]).displayName) : tx('Sono arrivati {0} nuovi patti.', incoming.length)
        setNotice({ text, open: incoming[0].id })
      } else if (sealed.length) {
        saveSeen(new Set([...(loadSeen() ?? []), ...sealed.map((t) => t.id)])) // visto qui: al rientro non serve la cerimonia
        setNotice({ text: tx('{0} ha sigillato il tuo patto.', otherPlayer(sealed[0]).displayName), open: sealed[0].id })
      }
    }, 20_000)
    return () => window.clearInterval(timer)
  }, [demoSession, source, refresh])
  const retry = () => {
    setSource('caricamento')
    setLoadError('')
    void load()
  }

  // Esegue un'azione, mostra l'esito e rilegge tutto. Dice se è andata a buon fine.
  const run = async (key: string, action: () => Promise<unknown>, done?: string) => {
    setBusy(key)
    setNotice(null)
    try {
      await action()
      if (done) setNotice({ text: done })
      return true
    } catch (err) {
      setNotice({ text: tradeError(err), error: true })
      return false
    } finally {
      setBusy('')
      await refresh().catch(() => undefined)
    }
  }

  // Tutti i patti letti (prima pagina e, se chiesti, i più vecchi), senza doppioni.
  const all = useMemo(() => [...trades, ...older.filter((o) => !trades.some((t) => t.id === o.id))], [trades, older])
  // Per ogni amico: quanti patti aperti da sigillare e in attesa (la riga nella lista lo dice).
  const openByFriend = useMemo(() => {
    const out: Record<string, FriendPacts> = {}
    for (const t of trades) {
      if (t.status !== 'PENDING') continue
      const u = otherPlayer(t).username
      const e = (out[u] ??= { incoming: 0, waiting: 0 })
      if (t.myRole === 'RECIPIENT') e.incoming++
      else e.waiting++
    }
    return out
  }, [trades])
  // Chi non è più amico ma ha ancora un patto aperto: resta raggiungibile per rifiutarlo o ritirarlo.
  const others = useMemo(() => {
    const seen = new Map<string, Player>()
    for (const t of trades) {
      const p = otherPlayer(t)
      if (t.status === 'PENDING' && !friends.some((f) => f.username === p.username)) seen.set(p.username, p)
    }
    return [...seen.values()]
  }, [trades, friends])

  // Su telefono il tavolo sta sotto la lista: scegliendo un amico o un patto ci si porta lì.
  const showTable = () => requestAnimationFrame(() => {
    if (window.matchMedia('(max-width: 1023px)').matches) tableRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  })
  const isFriend = (username: string) => friends.some((f) => f.username === username)
  const openTrade = (t: Trade) => {
    setFriend(otherPlayer(t).username)
    setDraft(null)
    setCeremony(null)
    setOffered(null)
    setFocus(t.id)
    showTable()
  }
  const compose = (next: Draft) => {
    if (!isFriend(next.friend)) return
    setFriend(next.friend)
    setCeremony(null)
    setOffered(null)
    setDraft(next)
    showTable()
  }
  // Dal pannello Amici: un patto nuovo con quell'amico, una volta sola, appena la lista degli amici è letta.
  const started = useRef(false)
  useEffect(() => {
    if (!startWith || started.current || source !== 'backend' || !friends.some((f) => f.username === startWith)) return
    started.current = true
    compose({ friend: startWith, give: [], get: [] })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startWith, source, friends])
  // Scegliere un amico: si apre il patto che aspetta te, o quello che aspetta lui; se non ce ne sono, si compone un patto nuovo.
  const choose = (username: string) => {
    const open = all.filter((t) => otherPlayer(t).username === username && t.status === 'PENDING').sort(byRelevance)[0]
    if (open) return openTrade(open)
    if (isFriend(username)) return compose({ friend: username, give: [], get: [] })
    setFriend(username)
    setDraft(null)
    setFocus(null)
  }

  // Patti più vecchi della prima pagina (oltre i 100): dal backend, una pagina alla volta.
  const loadOlder = async () => {
    if (loadingOlder || nextPage < 0) return
    setLoadingOlder(true)
    try {
      const page = await api.listTradesPage(nextPage, PAGE)
      setOlder((o) => [...o, ...page])
      setNextPage(page.length < PAGE ? -1 : nextPage + 1)
    } catch (err) {
      setNotice({ text: tradeError(err), error: true })
    } finally {
      setLoadingOlder(false)
    }
  }

  // Valute in alto a destra come in Sfide (stessa pagina a scorrimento verticale); su telefono stanno nella barra in alto.
  const head = (
    <>
      <CurrencyBar />
      <PageTitle title={tx('SCAMBI')} subtitle={tx('PATTI DI VINCOLO TRA AMICI')} />
    </>
  )

  const composing = !!draft && friends.some((f) => f.username === draft.friend)

  if (demoSession || source !== 'backend') {
    return (
      <main className="page scambi-page patti-page">
        {head}
        <div className="coll-vuoto" role={source === 'errore' ? 'alert' : 'status'}>
          {demoSession ? (
            <p>{tx('In modalità demo gli scambi non sono disponibili: serve il backend.')}</p>
          ) : source === 'caricamento' ? (
            <p>{tx('Caricamento degli scambi…')}</p>
          ) : (
            <>
              <p>{loadError}</p>
              <button type="button" className="q-btn q-btn--acciaio" onClick={retry}><span className="q-btn__in">{tx('Riprova')}</span></button>
            </>
          )}
        </div>
      </main>
    )
  }

  const selected = focus ? all.find((t) => t.id === focus) ?? null : null
  const draftFriend = draft ? friends.find((f) => f.username === draft.friend) : undefined
  const chosen = friend ? friends.find((f) => f.username === friend) ?? others.find((p) => p.username === friend) ?? null : null
  const thread = friend ? all.filter((t) => otherPlayer(t).username === friend).sort(byRelevance) : []

  // Accettare, rifiutare o ritirare: il patto resta sul tavolo, ora concluso, e scende tra i conclusi del filo.
  const settle = async (t: Trade, action: () => Promise<unknown>, done: string) => {
    if (!(await run(`scambio-${t.id}`, action, done))) return
    setFocus(t.id)
  }
  const accept = async (t: Trade) => {
    const before: Ceremony = { key: t.id, given: cardsIGive(t), got: cardsIGet(t), before: [tx('Tu dai'), tx('{0} dà', otherPlayer(t).displayName)] }
    const fresh = new Set(cardsIGet(t).filter((c) => !mine.some((m) => m.cardId === c.cardId)).map((c) => c.cardId))
    setBusy(`scambio-${t.id}`)
    setNotice(null)
    try {
      await api.acceptTrade(t.id)
      setFreshCards(fresh)
      setCeremony(before)
      setFocus(t.id)
      void loadCollection().catch(() => undefined) // le carte ricevute ora sono mie
    } catch (err) {
      setNotice({ text: tradeError(err), error: true })
    } finally {
      setBusy('')
      await refresh().catch(() => undefined)
    }
  }

  let table
  if (draft && draftFriend) {
    table = (
      <PactComposer
        key={`${draft.friend}-${draft.replaces ?? ''}`}
        api={api}
        friend={draftFriend}
        mine={mine}
        defense={defense}
        draft={draft}
        onCancel={() => {
          // si torna al patto aperto con lui, se c'è; altrimenti il tavolo resta libero
          setDraft(null)
          const open = thread.find((t) => t.status === 'PENDING')
          setFocus(open?.id ?? null)
        }}
        onSent={async (sent) => {
          // una controproposta sostituisce il patto ricevuto: dopo l'invio, quello si rifiuta
          if (draft.replaces) await api.declineTrade(draft.replaces).catch(() => undefined)
          await refresh().catch(() => undefined)
          setDraft(null)
          setFocus(sent.id)
          setOffered(sent.id)
          setNotice({ text: tx('Patto offerto a {0}: si sigilla quando lo accetta.', draftFriend.displayName) })
        }}
      />
    )
  } else if (selected) {
    table = (
      <PactView
        trade={selected}
        friendNow={isFriend(otherPlayer(selected).username)}
        busy={busy}
        ceremony={ceremony?.key === selected.id ? ceremony : null}
        fresh={ceremony?.key === selected.id ? freshCards : undefined}
        offered={offered === selected.id}
        onAccept={(t) => void accept(t)}
        onDecline={(t) => settle(t, () => api.declineTrade(t.id), tx('Patto rifiutato.'))}
        onCancel={(t) => settle(t, () => api.cancelTrade(t.id), tx('Patto ritirato.'))}
        onCounter={(t) => compose({ friend: otherPlayer(t).username, give: cardsIGive(t).map((c) => c.instanceId), get: cardsIGet(t).map((c) => c.instanceId), replaces: t.id })}
        onAgain={(t) => compose({ friend: otherPlayer(t).username, give: [], get: [] })}
      />
    )
  } else {
    table = (
      <PactTable
        aria-label={tx('Tavolo del patto')}
        state="vuoto"
        title={chosen ? tx('Nessun patto aperto con {0}', chosen.displayName) : friends.length ? tx('Scegli un amico') : tx('Il tavolo è libero')}
        status={
          chosen
            ? tx('Scegli un patto concluso qui sopra per rivederlo.')
            : friends.length
              ? tx('Tocca un amico nella lista: qui compaiono i patti con lui, e puoi offrirgliene uno nuovo.')
              : tx('I patti si stringono solo tra amici: cerca un giocatore nella colonna Amici.')
        }
        mine={{ label: tx('Tu offri'), cards: [], empty: '—' }}
        theirs={{ label: tx('Chiedi'), cards: [], empty: '—' }}
      />
    )
  }

  return (
    <main className={`page scambi-page patti-page ${composing ? 'patti-page--componi' : ''}`}>
      {head}
      {notice && (
        <p className={`sfide-esito patti-avviso ${notice.error ? 'sfide-esito--errore' : ''}`} role={notice.error ? 'alert' : 'status'}>
          <span>{notice.text}</span>
          {notice.open && (() => {
            const t = trades.find((x) => x.id === notice.open)
            return t && (
              <button type="button" className="m-chip" onClick={() => { openTrade(t); setNotice(null) }}>{tx('Apri')}</button>
            )
          })()}
        </p>
      )}

      <div className="patti">
        <FriendsPanel
          friends={friends}
          requests={requests}
          busy={busy}
          selected={friend ?? undefined}
          onSelect={choose}
          pacts={openByFriend}
          others={others}
          onAdd={(name) => run('aggiungi', () => api.sendFriendRequest(name), tx('Richiesta di amicizia inviata a {0}.', name))}
          onAccept={(r) => run(`rich-${r.id}`, () => api.acceptFriendRequest(r.id), tx('{0} è ora tra i tuoi amici.', r.displayName))}
          onDecline={(r) => run(`rich-${r.id}`, () => api.declineFriendRequest(r.id))}
          onCancel={(r) => run(`rich-${r.id}`, () => api.cancelFriendRequest(r.id))}
          onRemove={(f) => run(`amico-${f.username}`, () => api.removeFriend(f.username), tx('{0} non è più tra i tuoi amici.', f.displayName))}
          onBlock={(p) => run(`amico-${p.username}`, () => api.blockUser(p.username), tx('Hai bloccato {0}.', p.displayName))}
          onUnblock={(p) => run(`blocco-${p.username}`, () => api.unblockUser(p.username), tx('Hai sbloccato {0}.', p.displayName))}
          blocked={blocked}
          search={api.searchUsers}
        />

        <div className="patti__centro" ref={tableRef}>
          {chosen && (
            <PactThread
              name={chosen.displayName}
              pacts={thread}
              current={draft ? undefined : selected?.id}
              composing={!!draft}
              canCompose={isFriend(chosen.username)}
              morePages={trades.length >= PAGE && nextPage >= 0}
              loadingOlder={loadingOlder}
              onNew={() => compose({ friend: chosen.username, give: [], get: [] })}
              onOpen={openTrade}
              onOlder={() => void loadOlder()}
            />
          )}
          <div className="patti__tavolo">{table}</div>
        </div>
      </div>
    </main>
  )
}

// ---------- Il patto scelto, sul tavolo ----------
type ViewProps = {
  trade: Trade
  friendNow: boolean // l'altro è ancora tra gli amici: senza amicizia il patto non si può sigillare
  busy: string
  ceremony: Ceremony | null
  fresh?: Set<string>
  offered: boolean
  onAccept: (t: Trade) => void
  onDecline: (t: Trade) => void
  onCancel: (t: Trade) => void
  onCounter: (t: Trade) => void
  onAgain: (t: Trade) => void
}

function PactView({ trade: t, friendNow, busy, ceremony, fresh, offered, onAccept, onDecline, onCancel, onCounter, onAgain }: ViewProps) {
  const other = otherPlayer(t)
  const name = other.displayName
  const tab = tabOf(t)
  const working = busy === `scambio-${t.id}`
  // Un patto in attesa con chi non è più amico (amicizia tolta o giocatore bloccato) non si può sigillare:
  // il backend lo annulla, intanto qui si può solo rifiutarlo o ritirarlo.
  const noLongerFriends = t.status === 'PENDING' && !friendNow
  const status = noLongerFriends
    ? tx('Tu e {0} non siete più amici: questo patto non si può più sigillare.', name)
    : tab === 'arrivo'
      ? tx('{0} ti offre questo patto.', name)
      : tab === 'inviate'
        ? tx('In attesa che {0} lo sigilli. Puoi ritirarlo finché aspetta.', name)
        : t.status === 'ACCEPTED'
          ? tx('Le carte sono nella collezione di chi le ha ricevute.')
          : t.status === 'CANCELLED'
            ? t.myRole === 'PROPOSER' ? tx('Hai ritirato il patto.') : tx('{0} ha ritirato il patto.', name)
            : t.myRole === 'RECIPIENT' ? tx('Hai rifiutato il patto.') : tx('{0} ha rifiutato il patto.', name)

  // Sigillato: le carte sono già passate di mano (a sinistra quelle ora tue). Altrimenti: a sinistra ciò che dai.
  const sealed = t.status === 'ACCEPTED'
  const mineSide = sealed
    ? { label: tx('Ora tue'), cards: cardsIGet(t), fresh }
    : { label: tab === 'inviate' ? tx('Tu offri') : tx('Tu dai'), cards: cardsIGive(t) }
  const theirSide = sealed
    ? { label: tx('Ora di {0}', name), cards: cardsIGive(t) }
    : { label: tab === 'inviate' ? tx('Chiedi a {0}', name) : tab === 'arrivo' ? tx('{0} dà', name) : tx('Avresti ricevuto'), cards: cardsIGet(t) }

  let actions = null
  if (tab === 'arrivo') {
    actions = noLongerFriends ? (
      <button type="button" className="q-btn q-btn--acciaio" disabled={working} onClick={() => onDecline(t)}><span className="q-btn__in">{tx('Rifiuta')}</span></button>
    ) : (
      <>
        <button type="button" className="q-btn q-btn--argento patto__sigilla" disabled={working} onClick={() => onAccept(t)}>
          <span className="q-btn__in">{working ? tx('Sigillo…') : tx('Sigilla il patto')}</span>
        </button>
        <button type="button" className="q-btn q-btn--acciaio" disabled={working} onClick={() => onCounter(t)}><span className="q-btn__in">{tx('Controproposta')}</span></button>
        <button type="button" className="q-btn q-btn--acciaio" disabled={working} onClick={() => onDecline(t)}><span className="q-btn__in">{tx('Rifiuta')}</span></button>
      </>
    )
  } else if (tab === 'inviate') {
    actions = <button type="button" className="q-btn q-btn--acciaio" disabled={working} onClick={() => onCancel(t)}><span className="q-btn__in">{tx('Ritira il patto')}</span></button>
  } else if (friendNow) {
    actions = <button type="button" className="q-btn q-btn--acciaio" onClick={() => onAgain(t)}><span className="q-btn__in">{tx('Nuovo patto con {0}', name)}</span></button>
  }

  return (
    <PactTable
      aria-label={tx('Patto con {0}', name)}
      state={noLongerFriends ? 'sciolto' : stateOf(t)}
      mark={noLongerFriends ? { text: tx('Non più valido'), tone: 'chiuso' } : markOf(t)}
      title={tab === 'arrivo' ? tx('{0} ti offre un patto', name) : tab === 'inviate' ? tx('Hai offerto un patto a {0}', name) : t.myRole === 'PROPOSER' ? tx('Tuo patto con {0}', name) : tx('Patto di {0}', name)}
      status={
        <>
          <span>{status}</span>
          <small>{t.resolvedAt ? tx('Concluso: {0}', when(t.resolvedAt)) : tx('Offerto: {0}', when(t.createdAt))}</small>
        </>
      }
      mine={mineSide}
      theirs={theirSide}
      ceremony={ceremony}
      offered={offered}
      actions={actions}
    />
  )
}
