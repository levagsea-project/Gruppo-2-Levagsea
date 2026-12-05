import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { factions } from '../../data/factions'
import type { Page } from '../../data/navItems'
import { playModes, type PlayModeId } from '../../data/play'
import { resultLabel } from '../../data/profile'
import { ApiError, GENERIC } from '../../lib/api'
import { isDemoSession } from '../../lib/auth'
import { formatCredits, refreshBalance, useNextSeriesReward } from '../../lib/balance'
import { toFaction } from '../../lib/cards'
import { cancelRoom, createChallenge, getMyRoom, joinRoom, listRooms, openRoom, timeLeft, type Room } from '../../lib/challenges'
import { rememberSeries } from '../../lib/matches'
import { readPlayPrefs, writePlayPrefs } from '../../lib/playPrefs'
import { onRadioKeyDown } from '../../lib/radioKeys'
import { getSeries, refreshRating, useRating, markSeriesSeen, playMatchmaking, playRanked, seriesScore, signed, type DeckPick, type SeriesResponse } from '../../lib/series'
import type { Deck, FactionId, PlayStatus } from '../../types/deck'
import type { LoadState } from '../../hooks/useDecks'
import { useIsPhone } from '../../hooks/useIsPhone'
import { playBlockReason } from '../../hooks/usePlayStatus'
import BattleScreen from '../battle/BattleScreen'
import CurrencyBar from '../layout/CurrencyBar'
import PageTitle from '../layout/PageTitle'
import DeckSignature from './DeckSignature'
import '../../styles/challenges.css'
import '../../styles/play.css'
import '../../styles/stendardo.css'
import { tx } from '../../lib/i18n'

const Star = () => (
  <svg className="q-stella" aria-hidden="true" viewBox="0 0 20 28">
    <path d="M10 0l2.2 11.6L20 14l-7.8 2.4L10 28l-2.2-11.6L0 14l7.8-2.4z" fill="#8FD6DB" />
  </svg>
)

const FACTION_IDS: FactionId[] = ['artificiali', 'umani']

// Errori dopo i quali la lista dei mazzi o "posso giocare?" non sono più aggiornati.
const STALE_DECKS = new Set(['deck.outdated', 'deck.incomplete', 'deck.defense_required', 'deck.not_found'])

const POLL_MS = 10_000 // il backend non manda notifiche: le stanze si rileggono a intervalli

// Messaggio dopo un'azione, con l'eventuale collegamento a dove continuare.
type Outcome = { text: string; link?: 'profilo' | 'sfide'; again?: boolean }

// Errori passeggeri: ha senso riprovare la stessa azione.
const RETRY_CODES = new Set(['engine.unavailable', 'matchmaking.no_opponent'])
const canRetryError = (err: unknown) => err instanceof ApiError && (err.status === 0 || (!!err.code && RETRY_CODES.has(err.code)))

// Punti e crediti di una classificata, da aggiungere all'esito: «+12 punti, +15 crediti.»
const rankedGain = (series: SeriesResponse) => {
  if (series.kind !== 'RANKED') return ''
  const parts = [
    series.ratingChange != null && tx('{0} punti', signed(series.ratingChange)),
    !!series.creditsEarned && tx('+{0} crediti', formatCredits(series.creditsEarned)),
  ].filter(Boolean)
  return parts.length ? ` ${parts.join(', ')}.` : ''
}

// Il messaggio che resta sulla pagina dopo la battaglia.
const playedOutcome = (series: SeriesResponse): Outcome => {
  const s = seriesScore(series)
  return { text: tx('{0} {1}–{2} contro {3}.', resultLabel[s.result], s.won, s.lost, s.opponent) + rankedGain(series), link: 'profilo', again: true }
}

type RoomTab = 'entra' | 'apri'

type Props = {
  decks: Deck[]
  decksState: LoadState
  playStatus: PlayStatus | null
  playStatusFailed: boolean
  onNavigate: (page: Page) => void
  onOpenMatches: () => void
  onDecksChanged: () => void // rilegge mazzi e "posso giocare?"
}

// Pagina Gioca: 1) modalità in alto, 2) i mazzi al centro, 3) a destra il leggìo per avviare la modalità scelta.
// Una serie è al meglio delle 3 e le fazioni si scambiano a ogni partita, per questo serve un mazzo per fazione.
// Si gioca solo con mazzi non obsoleti e con un mazzo di difesa valido per entrambe le fazioni (GET /decks/play-status).
// Le modalità sono i quattro avvii del backend: POST /matchmaking, /ranked, /rooms (apri o entra) e /challenges.
// Solo la Classificata dà punti (GET /ranked/me) e crediti: quanto vale la prossima lo dice GET /wallet (nextSeriesReward).
// La serie finisce nello storico del backend (profilo); il browser ricorda turni e nomi dei mazzi (lib/matches.ts).
// All'apertura ripropone l'ultima configurazione (lib/playPrefs.ts), così chi ha i mazzi pronti parte con un clic.
export default function PlayPage({ decks, decksState, playStatus, playStatusFailed, onNavigate, onOpenMatches, onDecksChanged }: Props) {
  const [prefs] = useState(readPlayPrefs)
  const [modeId, setModeId] = useState<PlayModeId>(prefs.mode)
  const [chosen, setChosen] = useState<Partial<Record<FactionId, string>>>(prefs.decks)
  const [start, setStart] = useState<FactionId>(prefs.start)
  const [busy, setBusy] = useState('') // azione in corso: 'avvio' o il codice della stanza
  const [error, setError] = useState('')
  const [canRetry, setCanRetry] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [rooms, setRooms] = useState<Room[] | null>(null)
  const [myRoom, setMyRoom] = useState<Room | null>(null)
  const [roomsError, setRoomsError] = useState('')
  const [opponent, setOpponent] = useState('')
  const [roomTab, setRoomTab] = useState<RoomTab | null>(null) // scheda scelta in Stanza; null = la decide la situazione
  const [battle, setBattle] = useState<SeriesResponse | null>(null) // la serie da animare a tutto schermo
  const rating = useRating() // punteggio della Classificata; null = non ancora letto
  const nextReward = useNextSeriesReward()
  const loadSeq = useRef(0) // scarta le risposte arrivate dopo una lettura più recente
  const waitingCode = useRef<string | null>(null) // la mia stanza che era aperta all'ultima lettura
  const roomDeckNames = useRef<Record<FactionId, string> | null>(null) // i mazzi con cui ho aperto la stanza
  const firstRoomsLoad = useRef(true)
  const corpo = useRef<HTMLDivElement>(null)
  const phone = useIsPhone()

  const loadRooms = useCallback(async () => {
    const seq = ++loadSeq.current
    try {
      const [open, mine] = await Promise.all([listRooms(), getMyRoom()])
      if (seq !== loadSeq.current) return
      setRooms(open)
      setMyRoom(mine)
      setRoomsError('')

      // Tornando sulla pagina con una stanza ancora aperta si riparte da lì.
      if (firstRoomsLoad.current) {
        firstRoomsLoad.current = false
        if (mine?.status === 'OPEN') setModeId('stanza')
        // La stanza è stata giocata mentre non ero su questa pagina: se l'esito non è ancora stato letto, lo mostro qui.
        if (mine?.status === 'MATCHED' && mine.seriesId) {
          void getSeries(mine.seriesId)
            .then((series) => {
              if (!series.unread) return
              const played = playedOutcome(series)
              setOutcome((now) => now ?? { text: tx('Mentre eri via qualcuno è entrato nella tua stanza. {0}', played.text), link: 'profilo' })
              void markSeriesSeen(series.id).catch(() => {}) // se fallisce riapparirà tra i non letti
            })
            .catch(() => {}) // è una novità in più: se non arriva, la serie resta comunque nel profilo
        }
      }

      // La mia stanza era aperta e ora non lo è più: chi aspetta scopre così com'è andata.
      const waited = waitingCode.current
      waitingCode.current = mine?.status === 'OPEN' ? mine.code : null
      if (!mine || mine.code !== waited) return
      if (mine.status === 'EXPIRED') setOutcome({ text: tx('La tua stanza è scaduta senza avversari.') })
      if (mine.status === 'MATCHED') {
        setError('')
        try {
          if (!mine.seriesId) throw new Error('serie assente')
          const series = await getSeries(mine.seriesId)
          if (roomDeckNames.current) rememberSeries(series, roomDeckNames.current)
          setOutcome(playedOutcome(series))
          setBattle(series) // senza log: la battaglia li chiede al replay
          void markSeriesSeen(series.id).catch(() => {}) // il risultato è a schermo; se fallisce riapparirà tra i non letti
        } catch {
          setOutcome({ text: tx('Qualcuno è entrato nella tua stanza e la serie è stata giocata.'), link: 'profilo' })
        }
      }
    } catch (err) {
      if (seq === loadSeq.current) setRoomsError(err instanceof ApiError ? err.message : GENERIC)
    }
  }, [])

  useEffect(() => {
    if (isDemoSession()) return
    void loadRooms()
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadRooms()
    }, POLL_MS)
    return () => window.clearInterval(timer)
  }, [loadRooms])

  // Un mazzo ricordato può stare in fondo alla fila: la fila scorre fino a mostrarlo.
  useEffect(() => {
    corpo.current?.querySelectorAll('.play-mazzi, .play-mini').forEach((row) => {
      const on = row.querySelector('[aria-checked="true"]')
      if (!on) return
      const r = row.getBoundingClientRect()
      const b = on.getBoundingClientRect()
      if (b.left < r.left || b.right > r.right) row.scrollLeft += b.left - r.left - 10
    })
  }, [decks.length, phone])

  const demo = isDemoSession()
  const blocked = playBlockReason(playStatus)
  const mode = playModes.find((m) => m.id === modeId) ?? playModes[0]

  // Un mazzo non si può usare se è diventato obsoleto o se ha perso carte in uno scambio (incompleto).
  const incomplete = (d: Deck) => d.cards < d.maxCards
  const usable = (d: Deck) => !d.outdated && !incomplete(d)
  // Mazzo scelto per ogni fazione: quello cliccato, altrimenti il mazzo di difesa, altrimenti il primo usabile.
  const deckFor = (f: FactionId) => {
    const own = decks.filter((d) => d.faction === f && usable(d))
    return own.find((d) => d.id === chosen[f]) ?? own.find((d) => d.defense) ?? own[0] ?? null
  }
  const picked = { artificiali: deckFor('artificiali'), umani: deckFor('umani') }
  const missing = FACTION_IDS.filter((f) => !picked[f])

  const roomOpen = myRoom?.status === 'OPEN' ? myRoom : null
  // Stanza ha due strade: entrare in quella di un altro o aprire la propria. Senza una scelta si parte da quella utile ora.
  const roomView: RoomTab = roomTab ?? (roomOpen || !rooms?.length ? 'apri' : 'entra')
  const joining = modeId === 'stanza' && roomView === 'entra'
  // Il backend blocca i mazzi all'apertura: finché la stanza è aperta, qui non si possono cambiare.
  const waiting = modeId === 'stanza' && roomView === 'apri' && !!roomOpen
  const name = opponent.trim()

  const decksLoading = decksState === 'loading' && decks.length === 0
  const decksFailed = decksState === 'error' && decks.length === 0

  const a = picked.artificiali
  const u = picked.umani
  const pick: DeckPick | null = a && u ? { artificiali: a.id, umani: u.id } : null
  const deckNames = a && u ? { artificiali: a.name, umani: u.name } : null

  // Se non si può giocare: il motivo e l'azione che lo risolve, al posto del pulsante di avvio.
  const toDecks = () => onNavigate('mazzi')
  const missingHasDecks = missing.some((f) => decks.some((d) => d.faction === f))
  const fix: { text: string; label: string; action: () => void } | null =
    demo || decksLoading
      ? null
      : decksFailed
        ? { text: tx('Non riesco a leggere i tuoi mazzi.'), label: tx('Riprova'), action: onDecksChanged }
        : missing.length
          ? {
              text:
                missing.length === 2
                  ? decks.length
                    ? tx('I tuoi mazzi sono obsoleti: modificane uno per fazione per giocare.')
                    : tx('Crea un mazzo per ogni fazione per giocare.')
                  : tx('Ti serve un mazzo valido {0} {1}.', missing[0] === 'umani' ? tx('della') : tx('delle'), factions[missing[0]].name),
              label: missingHasDecks ? tx('Sistema i mazzi') : tx('Crea un mazzo'),
              action: missingHasDecks ? toDecks : () => onNavigate('nuovo-mazzo'),
            }
          : blocked
            ? { text: blocked, label: playStatus?.missingDefense.length ? tx('Scegli il mazzo di difesa') : tx('Aggiorna il mazzo di difesa'), action: toDecks }
            : playStatusFailed
              ? { text: tx('Non riesco a controllare i tuoi mazzi di difesa.'), label: tx('Riprova'), action: onDecksChanged }
              : null

  const otherFaction: FactionId = start === 'umani' ? 'artificiali' : 'umani'
  const statusLine = demo
    ? tx('In modalità demo non si gioca: serve il backend.')
    : decksLoading
      ? tx('Caricamento dei mazzi…')
      : fix
        ? fix.text
        : waiting
          ? tx('Puoi chiudere la stanza finché nessuno entra.')
          : joining
            ? tx('Entrando giochi subito con {0} e {1}.', picked.artificiali?.name, picked.umani?.name)
            : modeId === 'sfida' && !name
              ? tx('Scrivi il nome del giocatore che vuoi sfidare.')
              : tx('{0} e {1}, inizi con {2}.', picked[start]?.name, picked[otherFaction]?.name, factions[start].name)

  const canAct = !demo && !decksLoading && !fix && !busy
  const instant = modeId === 'libera' || modeId === 'classificata' // la serie si gioca subito, senza aspettare nessuno
  const canStart = canAct && (instant || (modeId === 'stanza' && roomView === 'apri' && !roomOpen) || (modeId === 'sfida' && !!name))

  // Dopo un avvio riuscito: alla prossima visita la pagina riparte da qui.
  const remember = (m: PlayModeId) => {
    if (pick) writePlayPrefs({ mode: m, start, decks: pick })
  }

  // Esegue un'azione, mostra esito o errore e rilegge le stanze.
  const run = async (id: string, action: () => Promise<Outcome>) => {
    setBusy(id)
    setError('')
    setCanRetry(false)
    setOutcome(null)
    try {
      setOutcome(await action())
    } catch (err) {
      setError(err instanceof ApiError ? err.message : GENERIC)
      setCanRetry(id === 'avvio' && canRetryError(err))
      if (err instanceof ApiError && err.code && STALE_DECKS.has(err.code)) onDecksChanged()
    } finally {
      setBusy('')
      void loadRooms()
    }
  }

  // La serie è già nello storico del backend: il browser ricorda solo turni e nomi dei mazzi.
  const finish = (series: SeriesResponse) => {
    if (deckNames) rememberSeries(series, deckNames)
    setBattle(series)
    return playedOutcome(series)
  }

  const startMode = () => {
    if (!canStart || !pick) return
    if (modeId === 'libera')
      void run('avvio', async () => {
        const series = await playMatchmaking(start, pick)
        remember('libera')
        return finish(series)
      })
    if (modeId === 'classificata')
      void run('avvio', async () => {
        const series = await playRanked(start, pick)
        remember('classificata')
        void refreshRating()
        void refreshBalance() // i crediti guadagnati e quanto vale la prossima
        return finish(series)
      })
    if (modeId === 'stanza')
      void run('avvio', async () => {
        const room = await openRoom(start, pick)
        remember('stanza')
        roomDeckNames.current = deckNames
        waitingCode.current = room.code
        setMyRoom(room)
        setRoomTab('apri')
        return { text: tx('Stanza aperta: resta qui, il risultato arriva appena entra qualcuno.') }
      })
    if (modeId === 'sfida')
      void run('avvio', async () => {
        await createChallenge(name, start, pick)
        remember('sfida')
        setOpponent('')
        return { text: tx('Sfida inviata a {0}: ha 48 ore per rispondere.', name), link: 'sfide' }
      })
  }

  const join = (room: Room) => {
    if (!canAct || !pick) return
    void run(room.code, async () => {
      const series = await joinRoom(room.code, pick)
      remember('stanza')
      return finish(series)
    })
  }

  const closeRoom = (room: Room) =>
    void run(room.code, async () => {
      await cancelRoom(room.code)
      waitingCode.current = null
      return { text: tx('Stanza chiusa.') }
    })

  const busyLabel = instant ? tx('In corso…') : modeId === 'stanza' ? tx('Apertura…') : tx('Invio…')
  const actionLabel =
    busy === 'avvio' ? busyLabel : instant && outcome?.again ? tx('Gioca ancora') : mode.action

  // Classificata: il mio punteggio e quanto paga la prossima serie di oggi (0 = crediti di oggi finiti).
  const rankedMeta = [
    rating != null && tx('Punteggio {0}', formatCredits(rating)),
    nextReward == null ? mode.meta : nextReward > 0 ? tx('La prossima vale {0} crediti', nextReward) : tx('Crediti di oggi finiti: si gioca per i punti'),
  ].filter(Boolean).join(' · ')

  // Perché servono due mazzi e che cos'è la Difesa: vale per tutte le modalità.
  const seriesNote = (
    <>
      <p><b>{tx('Serie al meglio delle 3.')}</b>{' '}{tx('Scegli un mazzo per fazione: a ogni partita le fazioni si scambiano.')}</p>
      <p><b>{tx('Difesa.')}</b>{' '}{tx('È il mazzo che ti rappresenta in Partita libera e in Classificata, anche quando non ci sei.')}</p>
      <button type="button" className="play-link" onClick={() => onNavigate('regole')}>{tx('Leggi le regole')}</button>
    </>
  )

  return (
    <main className="page play-page">
      {/* Intestazione: titolo a sinistra, Gestisci mazzi e valute a destra */}
      <header className="play-intestazione">
        <PageTitle title={tx('GIOCA')} subtitle={tx('SCEGLI MODALITÀ E MAZZI')} />
        <div className="play-intestazione__azioni">
          <button type="button" className="q-btn q-btn--acciaio play-gestisci" onClick={() => onNavigate('mazzi')}>
            <span className="q-btn__in">{tx('Gestisci mazzi')}</span>
          </button>
          <CurrencyBar />
        </div>
      </header>

      {/* Due colonne: a sinistra modalità (sopra) e mazzi (sotto), a destra il leggìo per tutta l'altezza.
          Così la pagina sta in una schermata senza scorrere. Su telefono le colonne si sciolgono (display: contents) */}
      <div className="play-corpo" ref={corpo}>
      <div className="play-sinistra">
      <div className="play-testa">
        <section aria-label={tx('Scegli la modalità')}>
          <div role="radiogroup" aria-label={tx('Modalità di gioco')} className="play-modi" onKeyDown={onRadioKeyDown}>
            {playModes.map((m) => (
              // Stendardo del design system Cattedrale (styles/stendardo.css): asta d'argento, telo con traforo, simbolo e nome
              <button key={m.id} type="button" role="radio" aria-checked={m.id === modeId} tabIndex={m.id === mode.id ? 0 : -1} className="q-stendardo" onClick={() => { setModeId(m.id); setError('') }}>
                <span className="q-stendardo__asta" aria-hidden="true" />
                <span className="q-stendardo__telo">
                  <span className="q-stendardo__in">
                    <svg className="q-stendardo__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      {m.paths.map((d) => <path key={d} d={d} />)}
                    </svg>
                    <span className="q-stendardo__nome">{m.banner ?? m.title}</span>
                    {/* le stanze aperte si vedono da qualsiasi modalità */}
                    {m.id === 'stanza' && !!rooms?.length && (
                      <span className="play-stendardo__n">
                        <span aria-hidden="true">{rooms.length}</span>
                        <span className="sr-only">{rooms.length === 1 ? tx(', 1 stanza aperta') : tx(', {0} stanze aperte', rooms.length)}</span>
                      </span>
                    )}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className="play-step play-step--mazzi" aria-labelledby="g-deck">
        <h2 id="g-deck" className="sr-only">{tx('Scegli i mazzi')}</h2>

        {decksLoading ? (
          <p className="play-nota" role="status">{tx('Caricamento dei mazzi…')}</p>
        ) : decksFailed ? (
          <p className="play-nota" role="alert">{tx('I mazzi non sono disponibili in questo momento.')}</p>
        ) : decks.length === 0 ? (
          <div className="q-tela play-vuoto">
            <div className="q-tela__in">
              <p>{tx('Non hai ancora nessun mazzo.')}</p>
              <button type="button" className="q-btn q-btn--argento" onClick={() => onNavigate('nuovo-mazzo')}>
                <span className="q-btn__in">{tx('Crea mazzo')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className={`play-fazioni ${waiting ? 'play-fazioni--ferme' : ''}`}>
            {FACTION_IDS.map((f) => {
              const faction = factions[f]
              const own = decks.filter((d) => d.faction === f)
              const groupId = `g-deck-${f}`
              // una sola tappa del Tab per fila: il mazzo scelto, oppure il primo se nessuno è sceglibile
              const tabStop = !waiting && picked[f] ? picked[f].id : own[0]?.id
              return (
                <div key={f} className="play-fazione">
                  <div className="q-marker play-fazione__testa">
                    <span className="play-rombo" aria-hidden="true" />
                    <h3 id={groupId} className="play-fazione__nome">{faction.name}</h3>
                    <span className="q-marker__line" />
                  </div>
                  {own.length === 0 ? (
                    <div className="play-fazione__vuoto">
                      <p>{tx('Nessun mazzo per questa fazione.')}</p>
                      <button type="button" className="q-btn q-btn--acciaio" onClick={() => onNavigate('nuovo-mazzo')}>
                        <span className="q-btn__in">{tx('Crea mazzo')}</span>
                      </button>
                    </div>
                  ) : phone ? (
                    /* su telefono una fila compatta con i soli mazzi utilizzabili: copertina e nome su una riga */
                    own.some(usable) ? (
                      <div role="radiogroup" aria-labelledby={groupId} className="play-mini" onKeyDown={onRadioKeyDown}>
                        {own.filter(usable).map((d, i) => {
                          const on = !waiting && d.id === picked[f]?.id
                          const shortName = d.name.replace(` (${faction.name})`, '')
                          return (
                            <button
                              key={d.id}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              aria-disabled={waiting}
                              aria-label={d.defense ? tx('{0}, mazzo di difesa', shortName) : shortName}
                              title={shortName}
                              tabIndex={(waiting ? i === 0 : on) ? 0 : -1}
                              className="k-mazzo play-k play-k--mini"
                              style={{ '--f': faction.tint, '--ft': faction.tintText } as CSSProperties}
                              onClick={() => !waiting && setChosen((c) => ({ ...c, [f]: d.id }))}
                            >
                              {/* la scatola del mazzo, come nella pagina Mazzi, in piccolo */}
                              <span className="k-scatola" aria-hidden="true">
                                <span className="k-fronte">
                                  <span className="k-arte" style={{ backgroundImage: `url(${faction.cover})`, backgroundPosition: faction.coverFocus }} />
                                  {d.defense && <span className="play-mini__difesa">{tx('Difesa')}</span>}
                                </span>
                              </span>
                              <span className="k-targa" aria-hidden="true">
                                <span className="k-nome">{shortName}</span>
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <p className="play-mini__vuoto">{tx('Nessun mazzo utilizzabile')}</p>
                    )
                  ) : (
                    <div role="radiogroup" aria-labelledby={groupId} className="play-mazzi" onKeyDown={onRadioKeyDown}>
                      {own.map((d) => {
                        const ok = usable(d) && !waiting
                        // a stanza aperta i mazzi in gioco sono quelli dell'apertura: nessuna carta risulta scelta qui
                        const on = !waiting && d.id === picked[f]?.id
                        return (
                          <button
                            key={d.id}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            aria-disabled={!ok}
                            tabIndex={d.id === tabStop ? 0 : -1}
                            className="k-mazzo play-k"
                            style={{ '--f': faction.tint, '--ft': faction.tintText } as CSSProperties}
                            onClick={() => ok && setChosen((c) => ({ ...c, [f]: d.id }))}
                          >
                            {/* la scatola del mazzo, come nella pagina Mazzi (k-*, decks.css) */}
                            <span className="k-scatola" aria-hidden="true">
                              <span className="k-fronte">
                                <span className="k-arte" style={{ backgroundImage: `url(${faction.cover})`, backgroundPosition: faction.coverFocus }} />
                              </span>
                            </span>
                            <span className="k-targa">
                              {/* la fazione è già nel titolo della colonna: a schermo il nome non la ripete */}
                              <span className="k-nome" title={d.name}>
                                <span aria-hidden="true">{d.name.replace(` (${faction.name})`, '')}</span>
                                <span className="sr-only">{d.name}</span>
                              </span>
                              <DeckSignature deckId={d.id} />
                              <span className={d.outdated || incomplete(d) ? 'play-conta play-conta--off' : 'play-conta'}>
                                {d.outdated ? tx('Obsoleto') : incomplete(d) ? tx('{0} / {1} carte', d.cards, d.maxCards) : d.defense ? tx('Difesa') : ''}
                              </span>
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* su telefono e su schermi grandi la spiegazione sta nel leggìo */}
        {!phone && <div className="play-serie play-serie--mazzi">{seriesNote}</div>}
      </section>
      </div>

      {/* Il leggìo: tutto ciò che serve per avviare la modalità scelta */}
      <div className="play-lato">
        <section className="play-step play-step--lato" aria-labelledby="g-avvio">
          <div className="q-tela q-tela--arco play-leggio">
            <div className="q-tela__in">
              <span className="play-leggio__rosone" aria-hidden="true" />
              <h2 id="g-avvio" className="play-leggio__titolo">{mode.title}</h2>
              <span className="q-divisorio" aria-hidden="true" />
              {modeId === 'stanza' && !demo && (
                <div className="coll-chips play-strade" role="radiogroup" aria-label={tx('Cosa vuoi fare')} onKeyDown={onRadioKeyDown}>
                  <button type="button" role="radio" className="m-chip" aria-checked={roomView === 'entra'} tabIndex={roomView === 'entra' ? 0 : -1} onClick={() => setRoomTab('entra')}>
                    {tx('Entra')}{rooms ? <span className="m-chip__n">{rooms.length}</span> : null}
                  </button>
                  <button type="button" role="radio" className="m-chip" aria-checked={roomView === 'apri'} tabIndex={roomView === 'apri' ? 0 : -1} onClick={() => setRoomTab('apri')}>
                    {roomOpen ? tx('La tua stanza') : tx('Apri la tua')}
                  </button>
                </div>
              )}
              <p className="play-leggio__desc">
                {modeId !== 'stanza' || demo
                  ? mode.desc
                  : joining
                    ? tx('Scegli chi sta aspettando: la serie parte subito con i mazzi selezionati.')
                    : roomOpen
                      ? tx('In attesa di un avversario. La stanza usa i mazzi con cui l’hai aperta.')
                      : tx('Apri una stanza con i mazzi selezionati e aspetta che entri qualcuno.')}
              </p>
              <p className="play-leggio__meta">{modeId === 'classificata' ? rankedMeta : mode.meta}</p>

              {modeId === 'stanza' &&
                (demo ? (
                  <p className="play-nota">{tx('In modalità demo le stanze non sono disponibili.')}</p>
                ) : roomsError && !rooms ? (
                  <p className="play-nota" role="alert">
                    {roomsError}{' '}
                    <button type="button" className="play-link" onClick={() => void loadRooms()}>{tx('Riprova')}</button>
                  </p>
                ) : !rooms ? (
                  <p className="play-nota" role="status">{tx('Caricamento delle stanze…')}</p>
                ) : joining || waiting ? (
                  <div className="play-stanze">
                    {waiting && roomOpen && (
                      <article className="play-stanza play-stanza--mia">
                        <div>
                          <h3>{roomOpen.code}</h3>
                          <p>{tx('Inizi con {0} · scade tra {1}', factions[toFaction(roomOpen.creatorFaction)].name, timeLeft(roomOpen.expiresAt))}</p>
                        </div>
                        <button type="button" className="q-btn q-btn--acciaio sfide-btn" disabled={!!busy} aria-busy={busy === roomOpen.code} onClick={() => closeRoom(roomOpen)}>
                          <span className="q-btn__in">{tx('Chiudi')}</span>
                        </button>
                      </article>
                    )}
                    {joining && rooms.map((r) => {
                      // Chi entra gioca la prima partita con la fazione opposta a quella del creatore.
                      const mine: FactionId = toFaction(r.creatorFaction) === 'umani' ? 'artificiali' : 'umani'
                      return (
                        <article key={r.id} className="play-stanza">
                          <div>
                            <h3>{r.creator.username}</h3>
                            <p>{tx('Inizi con {0} · scade tra {1}', factions[mine].name, timeLeft(r.expiresAt))}</p>
                          </div>
                          <button type="button" className="q-btn q-btn--argento sfide-btn" disabled={!canAct} aria-busy={busy === r.code} onClick={() => join(r)}>
                            <span className="q-btn__in">{busy === r.code ? tx('In corso…') : tx('Entra')}</span>
                          </button>
                        </article>
                      )
                    })}
                    {joining && rooms.length === 0 && (
                      <p className="play-nota">
                        {tx('Nessuno sta aspettando in questo momento.')}{' '}
                        <button type="button" className="play-link" onClick={() => setRoomTab('apri')}>{roomOpen ? tx('Torna alla tua stanza') : tx('Apri la tua')}</button>
                      </p>
                    )}
                  </div>
                ) : null)}

              {modeId === 'sfida' && (
                <div className="play-sfida">
                  <label htmlFor="g-avversario">{tx('Nome del giocatore')}</label>
                  <input
                    id="g-avversario"
                    className="sfide-campo"
                    value={opponent}
                    maxLength={32}
                    autoComplete="off"
                    onChange={(e) => setOpponent(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') startMode()
                    }}
                  />
                </div>
              )}

              {/* Schermi grandi: i mazzi con cui si parte e come funziona la serie riempiono il leggìo */}
              {!phone && !waiting && (
                <dl className="play-scelta">
                  {FACTION_IDS.map((f) => (
                    <div key={f}>
                      <dt>{factions[f].name}</dt>
                      <dd>{picked[f]?.name.replace(` (${factions[f].name})`, '') ?? tx('Nessun mazzo valido')}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {!phone && <div className="play-serie play-serie--leggio">{seriesNote}</div>}

              {/* Fazione della prima partita: nella seconda le fazioni si scambiano */}
              {!joining && !waiting && (
              <div className="play-inizio">
                <span id="g-start" className="play-inizio__etichetta">{tx('Prima partita con')}</span>
                {/* Bilancia: i due nomi ai lati di un filo, il rombo scivola verso la fazione scelta */}
                <div role="radiogroup" aria-labelledby="g-start" className="play-bilancia" data-lato={start === FACTION_IDS[0] ? 'sinistra' : 'destra'} onKeyDown={onRadioKeyDown}>
                  {FACTION_IDS.map((f) => (
                    <button key={f} type="button" role="radio" aria-checked={start === f} tabIndex={start === f ? 0 : -1} className="play-bilancia__lato" onClick={() => setStart(f)}>
                      {factions[f].name}
                    </button>
                  ))}
                  <span className="play-bilancia__asta" aria-hidden="true">
                    <span className="play-bilancia__rombo" />
                  </span>
                </div>
              </div>
              )}

              {phone && (
                <details className="play-guida">
                  <summary>
                    {tx('Come funziona la serie')}
                    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </summary>
                  <div className="play-serie">{seriesNote}</div>
                </details>
              )}
            </div>
            <span className="q-borchia q-borchia--n" />
          </div>
        </section>

        <div className="play-azione">
          {/* un solo annuncio: la zona è viva, i messaggi dentro non hanno un ruolo proprio */}
          <div className="play-riepilogo" role="status" aria-atomic="true">
            {busy && busy !== 'avvio' ? (
              <small>{tx('Operazione in corso…')}</small>
            ) : busy && instant ? (
              <small>{tx('Partita in corso: il motore sta giocando la serie…')}</small>
            ) : error ? (
              <small className="play-errore">
                {error}{' '}
                {canRetry && !fix && (
                  <button type="button" className="play-link" onClick={startMode}>{tx('Riprova')}</button>
                )}
              </small>
            ) : outcome ? (
              <small>
                {outcome.text}{' '}
                {outcome.link === 'profilo' && (
                  <button type="button" className="play-link" onClick={onOpenMatches}>{tx('Vedi nel profilo')}</button>
                )}
                {outcome.link === 'sfide' && (
                  <button type="button" className="play-link" onClick={() => onNavigate('sfide')}>{tx('Vai a Sfide')}</button>
                )}
              </small>
            ) : (
              <small>{statusLine}</small>
            )}
          </div>
          {fix ? (
            <button type="button" className="q-btn q-btn--argento play-rimedio" onClick={fix.action}>
              <span className="q-btn__in">{fix.label}</span>
            </button>
          ) : joining || waiting ? null : (
            <button type="button" className="q-btn q-btn--sigillo" disabled={!canStart} aria-busy={busy === 'avvio'} onClick={startMode}>
              <span className="q-btn__in">
                <Star />
                {actionLabel}
              </span>
              <span className="q-borchia q-borchia--w" />
              <span className="q-borchia q-borchia--e" />
            </button>
          )}
        </div>
      </div>
      </div>

      {battle && <BattleScreen key={battle.id} series={battle} onClose={() => setBattle(null)} onOpenMatches={onOpenMatches} />}
    </main>
  )
}
