import { useEffect, useState, type FormEvent } from 'react'
import { locale, tx } from '../../lib/i18n'
import PlayerProfileDialog from './PlayerProfileDialog'
import { initials, when, type Friend, type FriendRequests, type Player, type SearchResult } from '../../lib/trades'

// ---------- Iniziali nell'ogiva d'argento ----------
export function Initials({ player }: { player: Player }) {
  return (
    <span className="scambi-ini" aria-hidden="true">
      <span className="q-ogiva"><span className="q-ogiva__in">{initials(player)}</span></span>
    </span>
  )
}

const SEARCH_MIN = 3 // GET /users/search vuole almeno 3 caratteri
const SEARCH_WAIT_MS = 300 // si cerca quando si smette di scrivere

type Request = FriendRequests['received'][number]

type Props = {
  friends: Friend[]
  requests: FriendRequests
  blocked: Player[]
  busy: string
  search: (q: string) => Promise<SearchResult[]>
  onAdd: (username: string) => Promise<boolean>
  onAccept: (r: Request) => void
  onDecline: (r: Request) => void
  onCancel: (r: Request) => void
  onRemove: (f: Friend) => void
  onBlock: (p: Player) => void
  onUnblock: (p: Player) => void
  selected?: string // l'amico scelto: a destra ci sono i patti con lui
  onSelect: (username: string) => void
  pacts?: Record<string, FriendPacts> // patti aperti per amico: la riga lo dice senza doverla aprire
  others?: Player[] // non più amici ma con un patto ancora aperto: si possono aprire per rifiutarlo o ritirarlo
}

/** I patti aperti con un amico: da sigillare (tocca a te) e in attesa (tocca a lui). */
export type FriendPacts = { incoming: number; waiting: number }

// Colonna degli amici, il punto di partenza della pagina: si sceglie l'amico e a destra compaiono i patti con lui.
// Ogni riga dice lo stato dei patti aperti (da sigillare, in attesa). Sotto: richieste, aggiungi un amico, bloccati.
export default function FriendsPanel({ friends, requests, blocked, busy, search, onAdd, onAccept, onDecline, onCancel, onRemove, onBlock, onUnblock, selected, onSelect, pacts = {}, others = [] }: Props) {
  const [name, setName] = useState('')
  const [results, setResults] = useState<SearchResult[] | null>(null) // null = nessuna ricerca in corso
  const [menu, setMenu] = useState<string | null>(null) // amico con le azioni aperte
  const [confirm, setConfirm] = useState<{ username: string; action: 'rimuovi' | 'blocca' } | null>(null)
  const [viewing, setViewing] = useState<string | null>(null) // amico di cui si guarda il profilo
  const query = name.trim()
  const valid = query.length >= SEARCH_MIN

  // Ricerca mentre si scrive: una richiesta quando ci si ferma, le risposte vecchie si scartano.
  useEffect(() => {
    if (query.length < SEARCH_MIN) return setResults(null)
    let current = true
    const t = window.setTimeout(() => {
      search(query)
        .then((r) => current && setResults(r))
        .catch(() => current && setResults(null))
    }, SEARCH_WAIT_MS)
    return () => {
      current = false
      window.clearTimeout(t)
    }
  }, [query, search])

  const add = (username: string) => {
    if (busy) return
    void onAdd(username).then((ok) => {
      if (!ok) return
      setName('')
      setResults(null)
    })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (valid) add(query)
  }
  const since = (iso: string) => tx('Amici dal {0}', new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }))
  const relationLabel = (r: SearchResult) =>
    r.relation === 'FRIEND' ? tx('Già amici') : r.relation === 'REQUEST_SENT' ? tx('Richiesta inviata') : r.relation === 'REQUEST_RECEIVED' ? tx('Ti ha chiesto l’amicizia') : ''

  return (
    <section className="q-tela scambi-amici" aria-labelledby="scambi-amici-titolo">
      <div className="q-tela__in">
        <span id="scambi-amici-titolo" className="q-elenco__titolo">{tx('Amici · {0}', friends.length)}</span>
        {requests.received.length > 0 && (
          <div className="scambi-gruppo">
            <span className="scambi-freccia">{tx('Richieste')}</span>
            {requests.received.map((r) => (
              <div key={r.id} className="scambi-amico">
                <Initials player={r} />
                <span className="scambi-amico__nome"><b>{r.displayName}</b><small>{r.username}</small></span>
                <button type="button" className="m-chip" disabled={busy === `rich-${r.id}`} aria-label={tx('Accetta la richiesta di {0}', r.displayName)} onClick={() => onAccept(r)}>{tx('Accetta')}</button>
                <button type="button" className="m-chip scambi-x" disabled={busy === `rich-${r.id}`} aria-label={tx('Rifiuta la richiesta di {0}', r.displayName)} onClick={() => onDecline(r)}>✕</button>
              </div>
            ))}
          </div>
        )}

        {requests.sent.length > 0 && (
          <div className="scambi-gruppo">
            <span className="scambi-freccia">{tx('In attesa di risposta')}</span>
            {requests.sent.map((r) => (
              <div key={r.id} className="scambi-amico">
                <Initials player={r} />
                <span className="scambi-amico__nome"><b>{r.displayName}</b><small>{tx('Richiesta inviata {0}', when(r.createdAt).toLowerCase())}</small></span>
                <button type="button" className="m-chip scambi-x" disabled={busy === `rich-${r.id}`} aria-label={tx('Annulla la richiesta a {0}', r.displayName)} onClick={() => onCancel(r)}>✕</button>
              </div>
            ))}
          </div>
        )}

        <span className="scambi-freccia">{tx('I tuoi amici')}</span>
        {friends.length === 0 ? (
          <p className="scambi-vuoto">{tx('Non hai ancora amici. Cerca un giocatore per nome: i patti si stringono solo tra amici.')}</p>
        ) : (
          <ul className="scambi-elenco">
            {friends.map((f) => {
              const open = menu === f.username
              const asking = confirm?.username === f.username ? confirm.action : null
              const working = busy === `amico-${f.username}`
              return (
                <li key={f.username} className="scambi-amico scambi-amico--azioni amico" aria-current={selected === f.username || undefined}>
                  <div className="scambi-amico__riga">
                    <button type="button" className="amico__scegli" aria-current={selected === f.username || undefined} onClick={() => onSelect(f.username)}>
                      <Initials player={f} />
                      <span className="scambi-amico__nome">
                        <b>{f.displayName}</b>
                        <FriendState pacts={pacts[f.username]} fallback={since(f.since)} />
                      </span>
                    </button>
                    <button
                      type="button"
                      className="m-chip scambi-x"
                      aria-expanded={open}
                      aria-label={tx('Altre azioni per {0}', f.displayName)}
                      onClick={() => {
                        setMenu(open ? null : f.username)
                        setConfirm(null)
                      }}
                    >
                      ⋯
                    </button>
                  </div>
                  {open && !asking && (
                    <div className="scambi-amico__menu">
                      <button type="button" className="m-chip" onClick={() => { setMenu(null); setViewing(f.username) }}>{tx('Profilo')}</button>
                      <button type="button" className="m-chip" onClick={() => setConfirm({ username: f.username, action: 'rimuovi' })}>{tx('Togli dagli amici')}</button>
                      <button type="button" className="m-chip scambi-pericolo" onClick={() => setConfirm({ username: f.username, action: 'blocca' })}>{tx('Blocca')}</button>
                    </div>
                  )}
                  {open && asking && (
                    <div className="scambi-amico__menu" role="group" aria-label={asking === 'rimuovi' ? tx('Togli dagli amici') : tx('Blocca')}>
                      <p className="scambi-vuoto">
                        {asking === 'rimuovi'
                          ? tx('Le proposte in attesa con {0} verranno annullate.', f.displayName)
                          : tx('{0} non sarà più tuo amico e le proposte in attesa verranno annullate.', f.displayName)}
                      </p>
                      <button
                        type="button"
                        className="m-chip"
                        disabled={working}
                        onClick={() => {
                          setMenu(null)
                          setConfirm(null)
                          if (asking === 'rimuovi') onRemove(f)
                          else onBlock(f)
                        }}
                      >
                        {asking === 'rimuovi' ? tx('Togli') : tx('Blocca')}
                      </button>
                      <button type="button" className="m-chip" onClick={() => setConfirm(null)}>{tx('Annulla')}</button>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {others.length > 0 && (
          <div className="scambi-gruppo">
            <span className="scambi-freccia">{tx('Non più amici')}</span>
            <ul className="scambi-elenco">
              {others.map((p) => (
                <li key={p.username} className="scambi-amico amico" aria-current={selected === p.username || undefined}>
                  <button type="button" className="amico__scegli" aria-current={selected === p.username || undefined} onClick={() => onSelect(p.username)}>
                    <Initials player={p} />
                    <span className="scambi-amico__nome"><b>{p.displayName}</b><FriendState pacts={pacts[p.username]} fallback={p.username} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="scambi-gruppo amici__aggiungi">
          <span className="scambi-freccia">{tx('Aggiungi un amico')}</span>
          <form className="scambi-cerca" onSubmit={submit} role="search">
            <label className="sr-only" htmlFor="scambi-nuovo-amico">{tx('Nome del giocatore da aggiungere')}</label>
            <input
              id="scambi-nuovo-amico"
              className="sfide-campo scambi-campo"
              type="search"
              placeholder={tx('Cerca un giocatore')}
              maxLength={32}
              autoComplete="off"
              aria-controls="scambi-risultati"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button type="submit" className="m-chip" disabled={!valid || busy === 'aggiungi'}>{tx('Aggiungi')}</button>
          </form>

          {results && (
            <div id="scambi-risultati" className="scambi-gruppo" aria-live="polite">
              <span className="scambi-freccia">{tx('Giocatori trovati')}</span>
              {results.length === 0 && <p className="scambi-vuoto">{tx('Nessun giocatore con questo nome.')}</p>}
              {results.map((r) => (
                <div key={r.username} className="scambi-amico">
                  <Initials player={r} />
                  <span className="scambi-amico__nome"><b>{r.displayName}</b><small>{relationLabel(r) || r.username}</small></span>
                  {r.relation === 'NONE' && (
                    <button type="button" className="m-chip" disabled={busy === 'aggiungi'} aria-label={tx('Chiedi l’amicizia a {0}', r.displayName)} onClick={() => add(r.username)}>
                      {tx('Aggiungi')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

        </div>

        {blocked.length > 0 && (
          <div className="scambi-gruppo">
            <span className="scambi-freccia">{tx('Bloccati')}</span>
            {blocked.map((p) => (
              <div key={p.username} className="scambi-amico">
                <Initials player={p} />
                <span className="scambi-amico__nome"><b>{p.displayName}</b><small>{p.username}</small></span>
                <button type="button" className="m-chip" disabled={busy === `blocco-${p.username}`} aria-label={tx('Sblocca {0}', p.displayName)} onClick={() => onUnblock(p)}>{tx('Sblocca')}</button>
              </div>
            ))}
          </div>
        )}
      </div>
      {viewing && <PlayerProfileDialog username={viewing} onClose={() => setViewing(null)} />}
    </section>
  )
}

/** Sotto il nome: lo stato dei patti aperti con quell'amico, o (se non ce ne sono) da quando siete amici. */
function FriendState({ pacts, fallback }: { pacts?: FriendPacts; fallback: string }) {
  if (pacts?.incoming) return <small className="amico__stato amico__stato--azione">{pacts.incoming === 1 ? tx('1 patto da sigillare') : tx('{0} patti da sigillare', pacts.incoming)}</small>
  if (pacts?.waiting) return <small className="amico__stato amico__stato--attesa">{pacts.waiting === 1 ? tx('Patto in attesa della sua risposta') : tx('{0} patti in attesa della sua risposta', pacts.waiting)}</small>
  return <small>{fallback}</small>
}
