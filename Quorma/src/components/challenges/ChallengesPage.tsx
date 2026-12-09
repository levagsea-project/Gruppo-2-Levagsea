import { useCallback, useEffect, useState } from 'react'
import { factions } from '../../data/factions'
import type { Page } from '../../data/navItems'
import { resultLabel } from '../../data/profile'
import { playBlockReason } from '../../hooks/usePlayStatus'
import { ApiError, GENERIC } from '../../lib/api'
import { getSession, isDemoSession } from '../../lib/auth'
import { toFaction } from '../../lib/cards'
import {
  acceptChallenge, cancelChallenge, cancelRoom, declineChallenge, getMyRoom, joinRoom,
  listChallenges, listRooms, timeLeft, type Challenge, type Room,
} from '../../lib/challenges'
import { rememberSeries } from '../../lib/matches'
import { onRadioKeyDown } from '../../lib/radioKeys'
import { seriesScore, type DeckPick, type SeriesResponse } from '../../lib/series'
import type { Deck, FactionId, PlayStatus } from '../../types/deck'
import BattleScreen from '../battle/BattleScreen'
import CurrencyBar from '../layout/CurrencyBar'
import PageTitle from '../layout/PageTitle'
import '../../styles/collection.css'
import '../../styles/challenges.css'
import { tx, txAll } from '../../lib/i18n'

type Tab = 'ricevute' | 'inviate' | 'stanze'
type Played = ReturnType<typeof seriesScore>

const FACTION_IDS: FactionId[] = ['artificiali', 'umani']
const POLL_MS = 10_000 // il backend non manda notifiche: stanze e sfide si rileggono a intervalli
const STATUS: Record<Challenge['status'], string> = txAll({
  PENDING: 'In attesa', ACCEPTED: 'Giocata', DECLINED: 'Rifiutata', CANCELLED: 'Ritirata', EXPIRED: 'Scaduta',
})
const STALE_DECKS = new Set(['deck.outdated', 'deck.incomplete', 'deck.defense_required', 'deck.not_found'])

const Flag = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 21V3M6 4h12l-3 4.5 3 4.5H6" />
  </svg>
)

type Props = {
  decks: Deck[]
  playStatus: PlayStatus | null
  onNavigate: (page: Page) => void
  onOpenMatches: () => void
  /** rilegge mazzi, "posso giocare?" e il segnale sul menu */
  onChanged: () => void
  /** lanciare una sfida o aprire una stanza: si fa in Gioca */
  onPlay: (mode: 'sfida' | 'stanza') => void
}

/**
 * Sfide (design: Pagina-Sfide). Il design disegna missioni giornaliere e settimanali, che il backend non ha:
 * la stessa struttura (schede, righe, riepilogo a destra) ospita ciò che esiste, sfide per nome e stanze.
 * È la posta in arrivo: rispondere alle sfide, ritirare le proprie, entrare nelle stanze degli altri o chiudere la propria.
 * Lanciare una sfida e aprire una stanza si fa in Gioca, dove mazzi e fazione d'inizio sono già scelti.
 */
export default function ChallengesPage({ decks, playStatus, onNavigate, onOpenMatches, onChanged, onPlay }: Props) {
  const demo = isDemoSession()
  const me = getSession()?.username ?? ''
  const [tab, setTab] = useState<Tab>('ricevute')
  const [challenges, setChallenges] = useState<Challenge[] | null>(null)
  const [rooms, setRooms] = useState<Room[]>([])
  const [myRoom, setMyRoom] = useState<Room | null>(null)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState('') // id dell'azione in corso
  const [error, setError] = useState('')
  const [played, setPlayed] = useState<Played | null>(null)
  const [battle, setBattle] = useState<SeriesResponse | null>(null) // la serie da animare a tutto schermo
  const [chosen, setChosen] = useState<Partial<Record<FactionId, string>>>({})

  const load = useCallback(async () => {
    try {
      const [c, r, mine] = await Promise.all([listChallenges(), listRooms(), getMyRoom()])
      setChallenges(c)
      setRooms(r)
      setMyRoom(mine)
      setLoadError('')
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : GENERIC)
    }
  }, [])

  useEffect(() => {
    if (demo) return
    void load()
    const timer = window.setInterval(() => {
      if (!document.hidden) void load()
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [demo, load])

  const usable = (f: FactionId) => decks.filter((d) => d.faction === f && !d.outdated && d.cards >= d.maxCards)
  const deckFor = (f: FactionId) => {
    const own = usable(f)
    return own.find((d) => d.id === chosen[f]) ?? own.find((d) => d.defense) ?? own[0] ?? null
  }
  const a = deckFor('artificiali')
  const u = deckFor('umani')
  const pick: DeckPick | null = a && u ? { artificiali: a.id, umani: u.id } : null
  const blocked = playBlockReason(playStatus) || (pick ? '' : tx('Ti serve un mazzo valido per ogni fazione.'))
  const canAct = !demo && !blocked && !busy

  // Esegue un'azione, mostra l'eventuale errore e rilegge gli elenchi.
  const run = async (id: string, action: () => Promise<SeriesResponse | unknown>, isSeries = false) => {
    setBusy(id)
    setError('')
    setPlayed(null)
    try {
      const result = await action()
      if (isSeries && a && u) {
        const series = result as SeriesResponse
        rememberSeries(series, { artificiali: a.name, umani: u.name })
        setPlayed(seriesScore(series))
        setBattle(series)
      }
      onChanged()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : GENERIC)
      if (err instanceof ApiError && err.code && STALE_DECKS.has(err.code)) onChanged()
    } finally {
      setBusy('')
      void load()
    }
  }

  const list = challenges ?? []
  const received = list.filter((c) => c.opponent.username === me)
  const sent = list.filter((c) => c.challenger.username === me)
  // In attesa davvero: «PENDING» e non ancora scaduta. Il server segna le scadute più tardi; contarle darebbe un numero
  // sulla scheda senza nessuna sfida a cui rispondere. Conteggi ed elenco usano la stessa regola.
  const live = (c: Challenge) => c.status === 'PENDING' && Date.parse(c.expiresAt) > Date.now()
  const pendingReceived = received.filter(live).length
  const roomOpen = myRoom?.status === 'OPEN' ? myRoom : null
  const rows = tab === 'ricevute' ? received : sent
  const TABS: [Tab, string, number][] = [['ricevute', tx('Ricevute'), pendingReceived], ['inviate', tx('Inviate'), sent.filter(live).length], ['stanze', tx('Stanze'), rooms.length]]

  return (
    <main className="page sfide-page">
      <CurrencyBar />
      <PageTitle title={tx('SFIDE')} subtitle={tx('RISPONDI ALLE SFIDE ED ENTRA NELLE STANZE')} />

      <div className="sfide-corpo">
        <section className="sfide-lista" aria-label={tx('Sfide e stanze')}>
          <div className="sfide-schede">
            <div className="coll-chips" role="radiogroup" aria-label={tx('Tipo di sfida')} onKeyDown={onRadioKeyDown}>
              {TABS.map(([id, label, n]) => (
                <button key={id} type="button" role="radio" className="m-chip" aria-checked={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => { setTab(id); setError('') }}>
                  {label} <span className="m-chip__n">{n}</span>
                </button>
              ))}
            </div>
            <span className="q-marker__line" />
            <button type="button" className="sfide-link" onClick={() => onPlay(tab === 'stanze' ? 'stanza' : 'sfida')}>
              {tab === 'stanze' ? tx('Apri una stanza in Gioca') : tx('Sfida un giocatore in Gioca')}
            </button>
          </div>

          {(error || played) && (
            <div className={`sfide-esito ${error ? 'sfide-esito--errore' : ''}`} role={error ? 'alert' : 'status'}>
              {error || (played && (
                <>
                  {tx('{0} {1}–{2} contro {3}.', resultLabel[played.result], played.won, played.lost, played.opponent)}{' '}
                  <button type="button" className="play-link" onClick={onOpenMatches}>{tx('Vedi nel profilo')}</button>
                </>
              ))}
            </div>
          )}

          {demo ? (
            <p className="coll-vuoto">{tx('In modalità demo le sfide non sono disponibili: serve il backend.')}</p>
          ) : loadError && !challenges ? (
            <div className="coll-vuoto" role="alert">
              <p>{loadError}</p>
              <button type="button" className="q-btn q-btn--acciaio" onClick={() => void load()}><span className="q-btn__in">{tx('Riprova')}</span></button>
            </div>
          ) : !challenges ? (
            <p className="coll-vuoto" role="status">{tx('Caricamento delle sfide…')}</p>
          ) : tab === 'stanze' ? (
            <div className="sfide-righe">
              {roomOpen && (
                <article className="q-tela q-acceso">
                  <div className="q-tela__in x-sfida">
                    <span className="x-sigillo" aria-hidden="true"><Flag /></span>
                    <div>
                      <h3>{tx('La tua stanza')}</h3>
                      <p>{tx('Codice {0} · in attesa di un avversario · scade tra {1}', roomOpen.code, timeLeft(roomOpen.expiresAt))}</p>
                    </div>
                    <div className="x-premio">
                      <button type="button" className="q-btn q-btn--acciaio sfide-btn" disabled={!!busy} onClick={() => void run(roomOpen.code, () => cancelRoom(roomOpen.code))}>
                        <span className="q-btn__in">{tx('Chiudi')}</span>
                      </button>
                    </div>
                  </div>
                </article>
              )}
              {/* /rooms/mine resta sull'ultima stanza: l'avviso vale solo finché la stanza sarebbe stata aperta */}
              {myRoom?.status === 'MATCHED' && Date.parse(myRoom.expiresAt) > Date.now() && (
                <p className="sfide-esito">
                  {tx('Qualcuno è entrato nella tua stanza e la serie è stata giocata.')}{' '}
                  <button type="button" className="play-link" onClick={onOpenMatches}>{tx('Vedi nel profilo')}</button>
                </p>
              )}
              {rooms.map((r) => (
                <article key={r.id} className="q-tela">
                  <div className="q-tela__in x-sfida">
                    <span className="x-sigillo" aria-hidden="true"><Flag /></span>
                    <div>
                      <h3 className="x-nome">{r.creator.username}</h3>
                      <p>{tx('Gioca la prima partita con {0} · scade tra {1}', factions[toFaction(r.creatorFaction)].name, timeLeft(r.expiresAt))}</p>
                    </div>
                    <div className="x-premio">
                      <button type="button" className="q-btn q-btn--argento sfide-btn" disabled={!canAct} aria-busy={busy === r.code} onClick={() => pick && void run(r.code, () => joinRoom(r.code, pick), true)}>
                        <span className="q-btn__in">{busy === r.code ? tx('In corso…') : tx('Entra')}</span>
                      </button>
                    </div>
                  </div>
                </article>
              ))}
              {rooms.length === 0 && !roomOpen && (
                <div className="coll-vuoto">
                  <p>{tx('Nessuna stanza aperta: in Gioca puoi aprire la tua e aspettare che entri qualcuno.')}</p>
                  <button type="button" className="q-btn q-btn--argento" onClick={() => onPlay('stanza')}>
                    <span className="q-btn__in">{tx('Apri una stanza')}</span>
                  </button>
                </div>
              )}
            </div>
          ) : rows.length === 0 ? (
            <div className="coll-vuoto">
              <p>{tab === 'ricevute' ? tx('Non hai ricevuto sfide. Puoi lanciarne una tu.') : tx('Non hai inviato sfide.')}</p>
              <button type="button" className="q-btn q-btn--argento" onClick={() => onPlay('sfida')}>
                <span className="q-btn__in">{tx('Sfida un giocatore')}</span>
              </button>
            </div>
          ) : (
            <div className="sfide-righe">
              {rows.map((c) => {
                const incoming = tab === 'ricevute'
                const other = incoming ? c.challenger.username : c.opponent.username
                const pending = live(c)
                const theirFaction = incoming ? toFaction(c.challengerFaction) : toFaction(c.challengerFaction) === 'umani' ? 'artificiali' : 'umani'
                return (
                  <article key={c.id} className={`q-tela ${pending && incoming ? 'q-acceso' : ''} ${pending ? '' : 'x-riscossa-card'}`}>
                    <div className="q-tela__in x-sfida">
                      <span className="x-sigillo" aria-hidden="true"><Flag /></span>
                      <div>
                        <h3 className="x-nome">{other}</h3>
                        <p>{tx('{0} inizia con {1} · al meglio delle 3', other, factions[theirFaction].name)}</p>
                        <span className="sfide-stato">{pending ? tx('Scade tra {0}', timeLeft(c.expiresAt)) : STATUS[c.status === 'PENDING' ? 'EXPIRED' : c.status]}</span>
                      </div>
                      <div className="x-premio">
                        {pending && incoming && (
                          <>
                            <button type="button" className="q-btn q-btn--argento sfide-btn" disabled={!canAct} aria-busy={busy === c.id} onClick={() => pick && void run(c.id, () => acceptChallenge(c.id, pick), true)}>
                              <span className="q-btn__in">{busy === c.id ? tx('In corso…') : tx('Accetta')}</span>
                            </button>
                            <button type="button" className="sfide-link" disabled={!!busy} onClick={() => void run(`${c.id}-no`, () => declineChallenge(c.id))}>{tx('Rifiuta')}</button>
                          </>
                        )}
                        {pending && !incoming && (
                          <button type="button" className="q-btn q-btn--acciaio sfide-btn" disabled={!!busy} onClick={() => void run(c.id, () => cancelChallenge(c.id))}>
                            <span className="q-btn__in">{tx('Ritira')}</span>
                          </button>
                        )}
                        {c.status === 'ACCEPTED' && <button type="button" className="sfide-link" onClick={onOpenMatches}>{tx('Vedi risultato')}</button>}
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        {/* I mazzi con cui si risponde: accettando una sfida o entrando in una stanza si gioca con questi */}
        <aside className="sfide-lato" aria-labelledby="sfide-mazzi">
          <div className={`q-tela q-tela--arco ${pendingReceived ? 'q-braci' : ''}`}>
            <div className="q-tela__in sfide-form">
              <h2 id="sfide-mazzi" className="q-elenco__titolo">{tx('I tuoi mazzi')}</h2>
              <small>{tx('Accettando una sfida o entrando in una stanza giochi con questi.')}</small>
              {FACTION_IDS.map((f) => (
                <div key={f} className="sfide-mazzo">
                  <label htmlFor={`sfida-mazzo-${f}`}>{factions[f].name}</label>
                  <select id={`sfida-mazzo-${f}`} className="sfide-campo" value={deckFor(f)?.id ?? ''} disabled={usable(f).length === 0} onChange={(e) => setChosen((c) => ({ ...c, [f]: e.target.value }))}>
                    {usable(f).length === 0 && <option value="">{tx('Nessun mazzo valido')}</option>}
                    {usable(f).map((d) => (
                      <option key={d.id} value={d.id}>{d.name}{d.defense ? tx(' · Difesa') : ''}</option>
                    ))}
                  </select>
                </div>
              ))}
              {blocked && !demo && (
                <p className="m-regola m-regola--errore">
                  {blocked} <button type="button" className="play-link" onClick={() => onNavigate('mazzi')}>{tx('Gestisci mazzi')}</button>
                </p>
              )}
            </div>
            <span className="q-borchia q-borchia--n" />
          </div>
        </aside>
      </div>

      {battle && <BattleScreen key={battle.id} series={battle} onClose={() => setBattle(null)} onOpenMatches={onOpenMatches} />}
    </main>
  )
}
