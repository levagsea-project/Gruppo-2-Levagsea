import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { isDemoSession } from '../../lib/auth'
import { ApiError, GENERIC } from '../../lib/api'
import { locale, tx } from '../../lib/i18n'
import * as api from '../../lib/trades'
import type { Friend, FriendRequests, Player, SearchResult } from '../../lib/trades'
import { Initials } from '../trades/FriendsPanel'
import PlayerProfileDialog from '../trades/PlayerProfileDialog'
import '../../styles/collection.css' // m-chip, q-elenco__titolo
import '../../styles/challenges.css' // sfide-campo
import '../../styles/trades.css' // righe degli amici, ogive con le iniziali
import '../../styles/friends-drawer.css'

// Gli amici da ogni pagina: un pannello che entra da destra sopra la pagina, aperto dal pulsante accanto alle valute (su
// telefono dall'icona nella barra in alto). Toccando un amico si aprono le sue azioni: proporre uno scambio, sfidarlo,
// guardarne il profilo, toglierlo o bloccarlo. Sotto: richieste ricevute e inviate, aggiungi un amico, bloccati.
// La pagina Scambi ha la sua lista, legata ai patti; questa è la stessa rubrica, raggiungibile ovunque.

const SEARCH_MIN = 3 // GET /users/search vuole almeno 3 caratteri
const SEARCH_WAIT_MS = 300

type Props = {
  open: boolean
  onClose: () => void
  onTrade: (username: string) => void
  onChallenge: (username: string) => void
  /** richieste cambiate: il numero sul pulsante va riletto */
  onChanged: () => void
}

type Data = { friends: Friend[]; requests: FriendRequests; blocked: Player[] }

/**
 * Il pannello degli amici: amici, richieste ricevute e inviate, ricerca e giocatori bloccati.
 * @param onTrade apre la proposta di scambio con un amico
 * @param onChallenge apre la sfida a un amico
 * @param onChanged avvisa che il numero di richieste è cambiato
 */
export default function FriendsDrawer({ open, onClose, onTrade, onChallenge, onChanged }: Props) {
  const panel = useRef<HTMLElement>(null)
  const [data, setData] = useState<Data | null>(null)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)
  const [expanded, setExpanded] = useState<string | null>(null) // amico con le azioni aperte
  const [confirm, setConfirm] = useState<{ username: string; action: 'rimuovi' | 'blocca' } | null>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const demo = isDemoSession()

  const load = useCallback(async () => {
    try {
      const [friends, requests, blocked] = await Promise.all([api.listFriends(), api.listFriendRequests(), api.listBlocks()])
      setData({ friends, requests, blocked })
      setLoadError('')
    } catch (err) {
      setLoadError(err instanceof ApiError ? api.tradeError(err) : GENERIC)
    }
  }, [])

  // Si rilegge a ogni apertura, e ogni 20 secondi finché resta aperto con la scheda in vista: amici e richieste
  // cambiano anche dall'altra parte (un amico che accetta), e il pannello non deve restare su «in attesa».
  // Gli avvisi appartengono all'apertura in cui sono nati: chiudendo se ne vanno, e non riaffiorano dopo.
  useEffect(() => {
    if (!open) {
      setNotice(null)
      return
    }
    if (demo) return
    void load()
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, 20_000)
    return () => window.clearInterval(id)
  }, [open, demo, load])

  // Aperto: il fuoco entra nel pannello; chiuso: torna a chi l'aveva aperto. Esc chiude.
  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    panel.current?.focus()
    return () => opener?.focus?.()
  }, [open])

  const run = async <T,>(key: string, work: () => Promise<T>, done?: string | ((result: T) => string)) => {
    if (busy) return false
    setBusy(key)
    setNotice(null)
    try {
      const result = await work()
      await load()
      onChanged()
      if (done) setNotice({ text: typeof done === 'function' ? done(result) : done })
      return true
    } catch (err) {
      setNotice({ text: err instanceof ApiError ? api.tradeError(err) : GENERIC, error: true })
      return false
    } finally {
      setBusy('')
    }
  }

  // Il fuoco resta nel pannello finché è aperto (Tab e Maiusc+Tab girano al suo interno).
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && !viewing) {
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'Tab' || !panel.current) return
    const items = [...panel.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), [tabindex="0"]')]
    if (!items.length) return
    const first = items[0], last = items[items.length - 1]
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }

  const go = (fn: (u: string) => void, username: string) => {
    setExpanded(null)
    onClose()
    fn(username)
  }

  const since = (iso: string) => tx('Amici dal {0}', new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }))
  const friends = data?.friends ?? []
  const received = data?.requests.received ?? []
  const sent = data?.requests.sent ?? []

  return (
    <div className="amici" data-open={open || undefined} hidden={!open}>
      <div className="amici__velo" aria-hidden="true" onClick={onClose} />
      <aside ref={panel} className="amici-cassetto" role="dialog" aria-modal="true" aria-labelledby="amici-titolo" tabIndex={-1} onKeyDown={onKeyDown}>
        <header className="amici-cassetto__testa">
          <h2 id="amici-titolo">{tx('Amici')}{data && <span className="amici-cassetto__conto">{friends.length}</span>}</h2>
          <button type="button" className="amici-cassetto__chiudi" aria-label={tx('Chiudi gli amici')} onClick={onClose}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </header>

        <div className="amici-cassetto__corpo">
          {notice && (
            <p className={`amici-avviso${notice.error ? ' amici-avviso--errore' : ''}`} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>
          )}

          {demo ? (
            <p className="scambi-vuoto">{tx('Gli amici sono disponibili solo con il backend.')}</p>
          ) : !data ? (
            loadError ? (
              <div className="amici-errore" role="alert">
                <p className="scambi-vuoto">{loadError}</p>
                <button type="button" className="m-chip" onClick={() => void load()}>{tx('Riprova')}</button>
              </div>
            ) : (
              <p className="scambi-vuoto" role="status">{tx('Caricamento degli amici…')}</p>
            )
          ) : (
            <>
              {received.length > 0 && (
                <section className="amici-gruppo amici-gruppo--richieste" aria-labelledby="amici-richieste">
                  <h3 id="amici-richieste" className="scambi-freccia">{tx('Richieste · {0}', received.length)}</h3>
                  {received.map((r) => (
                    <div key={r.id} className="scambi-amico">
                      <Initials player={r} />
                      <span className="scambi-amico__nome"><b>{r.displayName}</b><small>{tx('Ti ha chiesto l’amicizia')}</small></span>
                      <button type="button" className="m-chip" disabled={busy === `rich-${r.id}`} aria-label={tx('Accetta la richiesta di {0}', r.displayName)} onClick={() => void run(`rich-${r.id}`, () => api.acceptFriendRequest(r.id), tx('{0} è ora tra i tuoi amici.', r.displayName))}>{tx('Accetta')}</button>
                      <button type="button" className="m-chip amici-icona" disabled={busy === `rich-${r.id}`} aria-label={tx('Rifiuta la richiesta di {0}', r.displayName)} onClick={() => void run(`rich-${r.id}`, () => api.declineFriendRequest(r.id))}>
                        <CloseIcon />
                      </button>
                    </div>
                  ))}
                </section>
              )}

              <section className="amici-gruppo" aria-labelledby="amici-tuoi">
                <h3 id="amici-tuoi" className="scambi-freccia">{tx('I tuoi amici')}</h3>
                {friends.length === 0 ? (
                  <p className="scambi-vuoto">{tx('Non hai ancora amici. Cerca un giocatore qui sotto: con gli amici puoi scambiare carte e lanciare sfide.')}</p>
                ) : (
                  <ul className="scambi-elenco amici-elenco">
                    {friends.map((f) => {
                      const isOpen = expanded === f.username
                      const asking = confirm?.username === f.username ? confirm.action : null
                      return (
                        <li key={f.username} className="amici-amico">
                          <div className="amici-amico__riga">
                            <Initials player={f} />
                            <span className="amici-amico__nome"><b>{f.displayName}</b><small title={since(f.since)}>{new Date(f.since).toLocaleDateString(locale(), { day: 'numeric', month: 'short' })}</small></span>
                            <button type="button" className="amici-amico__ico" aria-label={tx('Proponi uno scambio')} title={tx('Proponi uno scambio')} onClick={() => go(onTrade, f.username)}>
                              <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5" /></svg>
                            </button>
                            <button type="button" className="amici-amico__ico" aria-label={tx('Sfidalo')} title={tx('Sfidalo')} onClick={() => go(onChallenge, f.username)}>
                              <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M6 21V4M6 4h11l-2.5 4 2.5 4H6" /></svg>
                            </button>
                            <button
                              type="button"
                              className="amici-amico__ico"
                              aria-expanded={isOpen}
                              aria-label={tx('Altre azioni per {0}', f.displayName)}
                              onClick={() => {
                                setExpanded(isOpen ? null : f.username)
                                setConfirm(null)
                              }}
                            >
                              <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><circle cx="5.5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="18.5" cy="12" r="1.6" /></svg>
                            </button>
                          </div>
                          {isOpen && (
                            <div className="amici-amico__menu" role="group" aria-label={tx('Altre azioni per {0}', f.displayName)}>
                              {!asking ? (
                                <>
                                  <button type="button" className="m-chip" onClick={() => setViewing(f.username)}>{tx('Profilo')}</button>
                                  <button type="button" className="m-chip" onClick={() => setConfirm({ username: f.username, action: 'rimuovi' })}>{tx('Togli dagli amici')}</button>
                                  <button type="button" className="m-chip scambi-pericolo" onClick={() => setConfirm({ username: f.username, action: 'blocca' })}>{tx('Blocca')}</button>
                                </>
                              ) : (
                                <>
                                  <p className="scambi-vuoto">{asking === 'rimuovi' ? tx('Le proposte in attesa con {0} verranno annullate.', f.displayName) : tx('{0} non sarà più tuo amico e le proposte in attesa verranno annullate.', f.displayName)}</p>
                                  <button
                                    type="button"
                                    className={`m-chip${asking === 'blocca' ? ' scambi-pericolo' : ''}`}
                                    disabled={busy === `amico-${f.username}`}
                                    onClick={() => {
                                      setConfirm(null)
                                      setExpanded(null)
                                      void (asking === 'rimuovi'
                                        ? run(`amico-${f.username}`, () => api.removeFriend(f.username), tx('{0} non è più tra i tuoi amici.', f.displayName))
                                        : run(`amico-${f.username}`, () => api.blockUser(f.username), tx('Hai bloccato {0}.', f.displayName)))
                                    }}
                                  >
                                    {asking === 'rimuovi' ? tx('Togli') : tx('Blocca')}
                                  </button>
                                  <button type="button" className="m-chip" onClick={() => setConfirm(null)}>{tx('Annulla')}</button>
                                </>
                              )}
                            </div>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>

              {sent.length > 0 && (
                <section className="amici-gruppo" aria-labelledby="amici-inviate">
                  <h3 id="amici-inviate" className="scambi-freccia">{tx('In attesa di risposta')}</h3>
                  {sent.map((r) => (
                    <div key={r.id} className="scambi-amico">
                      <Initials player={r} />
                      <span className="scambi-amico__nome"><b>{r.displayName}</b><small>{tx('Richiesta inviata {0}', api.when(r.createdAt).toLowerCase())}</small></span>
                      <button type="button" className="m-chip amici-icona" disabled={busy === `rich-${r.id}`} aria-label={tx('Annulla la richiesta a {0}', r.displayName)} onClick={() => void run(`rich-${r.id}`, () => api.cancelFriendRequest(r.id))}>
                        <CloseIcon />
                      </button>
                    </div>
                  ))}
                </section>
              )}

              <AddFriend busy={busy === 'aggiungi'} onAdd={(name) =>
                  run('aggiungi', () => api.sendFriendRequest(name), (r) =>
                    // se l'altro ti aveva già invitato, il server vi rende subito amici: dirlo, non «richiesta inviata»
                    r && typeof r === 'object' && 'friend' in r ? tx('Ora tu e {0} siete amici.', name) : tx('Richiesta di amicizia inviata a {0}.', name),
                  )
                } />

              {data.blocked.length > 0 && (
                <section className="amici-gruppo" aria-labelledby="amici-bloccati">
                  <h3 id="amici-bloccati" className="scambi-freccia">{tx('Bloccati')}</h3>
                  {data.blocked.map((p) => (
                    <div key={p.username} className="scambi-amico">
                      <Initials player={p} />
                      <span className="scambi-amico__nome"><b>{p.displayName}</b><small>{p.username}</small></span>
                      <button type="button" className="m-chip" disabled={busy === `blocco-${p.username}`} aria-label={tx('Sblocca {0}', p.displayName)} onClick={() => void run(`blocco-${p.username}`, () => api.unblockUser(p.username), tx('Hai sbloccato {0}.', p.displayName))}>{tx('Sblocca')}</button>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      </aside>
      {viewing && <PlayerProfileDialog username={viewing} onClose={() => setViewing(null)} />}
    </div>
  )
}

function CloseIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  )
}

// Cerca un giocatore per nome mentre si scrive e gli chiede l'amicizia.
function AddFriend({ busy, onAdd }: { busy: boolean; onAdd: (username: string) => Promise<boolean> }) {
  const [name, setName] = useState('')
  const [results, setResults] = useState<SearchResult[] | null>(null)
  const query = name.trim()
  const valid = query.length >= SEARCH_MIN

  useEffect(() => {
    if (query.length < SEARCH_MIN) return setResults(null)
    let current = true
    const t = window.setTimeout(() => {
      api.searchUsers(query)
        .then((r) => current && setResults(r))
        .catch(() => current && setResults(null))
    }, SEARCH_WAIT_MS)
    return () => {
      current = false
      window.clearTimeout(t)
    }
  }, [query])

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
  const relationLabel = (r: SearchResult) =>
    r.relation === 'FRIEND' ? tx('Già amici') : r.relation === 'REQUEST_SENT' ? tx('Richiesta inviata') : r.relation === 'REQUEST_RECEIVED' ? tx('Ti ha chiesto l’amicizia') : ''

  return (
    <section className="amici-gruppo" aria-labelledby="amici-aggiungi">
      <h3 id="amici-aggiungi" className="scambi-freccia">{tx('Aggiungi un amico')}</h3>
      <form className="scambi-cerca" onSubmit={submit} role="search">
        <label className="sr-only" htmlFor="amici-nuovo">{tx('Nome del giocatore da aggiungere')}</label>
        <input
          id="amici-nuovo"
          className="sfide-campo scambi-campo"
          type="search"
          placeholder={tx('Cerca un giocatore')}
          maxLength={32}
          autoComplete="off"
          aria-controls="amici-risultati"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button type="submit" className="m-chip" disabled={!valid || busy}>{tx('Aggiungi')}</button>
      </form>
      {results && (
        <div id="amici-risultati" className="scambi-gruppo" aria-live="polite">
          {results.length === 0 && <p className="scambi-vuoto">{tx('Nessun giocatore con questo nome.')}</p>}
          {results.map((r) => (
            <div key={r.username} className="scambi-amico">
              <Initials player={r} />
              <span className="scambi-amico__nome"><b>{r.displayName}</b><small>{relationLabel(r) || r.username}</small></span>
              {r.relation === 'NONE' && (
                <button type="button" className="m-chip" disabled={busy} aria-label={tx('Chiedi l’amicizia a {0}', r.displayName)} onClick={() => add(r.username)}>
                  {tx('Aggiungi')}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/** L'icona degli amici (due persone). */
export function FriendsIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
      <path d="M15.5 5.2a3 3 0 0 1 0 5.6M17.5 14.3c1.6.6 2.7 2.2 3 4.7" />
    </svg>
  )
}
