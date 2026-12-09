import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useCurrentPlayer } from '../../data/player'
import { factions } from '../../data/factions'
import { resultLabel } from '../../data/profile'
import type { Game, Series } from '../../data/profile'
import { ApiError, GENERIC } from '../../lib/api'
import { pagePath } from '../../lib/appPaths'
import { formatWhen, modeLabel } from '../../lib/matches'
import { getSeries, type SeriesResponse } from '../../lib/series'
import BattleScreen from '../battle/BattleScreen'
import ResultLabel from './ResultLabel'
import { tx, locale } from '../../lib/i18n'

type Props = { series: Series; onLoadDetail: (s: Series, g: Game) => Promise<void> }

// Replay che per ora non può esserci: la partita è di una versione (o di un regolamento) il cui motore non è acceso.
// Riprovare non serve, a differenza di engine.unavailable (503, motore giù). Un nuovo codice definitivo va aggiunto qui.
const REPLAY_GONE = new Set(['replay.engine_version_mismatch', 'replay.ruleset_mismatch'])
const codeOf = (err: unknown) => (err instanceof ApiError ? err.code : null)

/**
 * Pannello a destra dello storico: la serie scelta (esito, punteggio, avversario) e le sue partite, una alla volta.
 * Turni e mani di una partita vengono dal suo log: se il browser non lo conosce, lo chiede al replay
 * (il motore rigioca la partita, qualche istante) e da lì in poi lo ricorda.
 */
export default function MatchDetail({ series, onLoadDetail }: Props) {
  const [n, setN] = useState(series.games[0]?.n ?? 1)
  const [copied, setCopied] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [errorCode, setErrorCode] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [replay, setReplay] = useState<SeriesResponse | null>(null) // la serie da rivedere a tutto schermo
  const [replayLoading, setReplayLoading] = useState(false)
  const [replayError, setReplayError] = useState('')
  const [replayErrorCode, setReplayErrorCode] = useState<string | null>(null)
  const player = useCurrentPlayer()
  const navigate = useNavigate()
  const game = series.games.find((g) => g.n === n) ?? series.games[0]
  const missing = !!game && !game.detail

  useEffect(() => {
    if (!game || !missing) return
    let current = true
    setLoading(true)
    setError('')
    setErrorCode(null)
    onLoadDetail(series, game)
      .catch((err) => {
        if (!current) return
        setError(err instanceof ApiError ? err.message : GENERIC)
        setErrorCode(codeOf(err))
      })
      .finally(() => current && setLoading(false))
    return () => {
      current = false
    }
    // series e game cambiano a ogni lettura del dettaglio: bastano gli id e "manca il dettaglio"
  }, [series.id, game?.matchId, missing, attempt])

  const code = series.code ?? series.id
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* il browser ha negato l'accesso agli appunti: non facciamo nulla */
    }
  }

  const detail = game?.detail
  // Le partite di una serie sono della stessa versione: se il replay di una non può esserci, non c'è per nessuna.
  const gone = [errorCode, replayErrorCode].some((c) => !!c && REPLAY_GONE.has(c))

  // La serie arriva senza log: la battaglia li chiede al replay, partita per partita.
  const openReplay = async () => {
    setReplayLoading(true)
    setReplayError('')
    setReplayErrorCode(null)
    try {
      setReplay(await getSeries(series.id))
    } catch (err) {
      setReplayError(err instanceof ApiError ? err.message : GENERIC)
      setReplayErrorCode(codeOf(err))
    } finally {
      setReplayLoading(false)
    }
  }

  // «Spiega questa partita»: la chat dell'Arbitro nelle Regole, con questa partita collegata (il bot la manda come match)
  const explain = () => {
    const q = new URLSearchParams({ partita: series.id, gioco: String(game?.n ?? 1) })
    navigate(`${pagePath('regole')}?${q}`)
  }

  return (
    <section className="q-tela pf-detail" aria-label={tx('Dettaglio serie')}>
      <div className="q-tela__in">
        <span className="pf-label">{tx('Serie · {0}', modeLabel(series))}</span>
        <div className="pf-detail-head">
          <span className="pf-detail-esito">
            <ResultLabel result={series.result} className="pf-detail-result" />
            <span className="pf-punteggio" aria-label={`${series.won} a ${series.lost}`}>{series.won}–{series.lost}</span>
          </span>
          <time>{formatWhen(series.finishedAt)}</time>
        </div>

        <div className="pf-versus">
          <div>
            <b>{player.name}</b>
          </div>
          <em>{tx('Contro')}</em>
          <div className="is-right">
            <b>{series.opponent}</b>
          </div>
        </div>

        {/* Le partite della serie: una scheda per partita, con il suo esito */}
        <div className="pf-filters pf-partite" role="group" aria-label={tx('Partite della serie')}>
          {series.games.map((g) => (
            <button key={g.n} type="button" className="pf-tab pf-partita" aria-pressed={g.n === game?.n} onClick={() => setN(g.n)}>
              {tx('Partita {0}', g.n)}
              <small className={`is-${g.result}`}>{resultLabel[g.result]}</small>
            </button>
          ))}
        </div>

        {game && (
          <>
            <p className="pf-partita-fazioni">
              {factions[game.myFaction].name}
              {game.deck && <span> · {game.deck}</span>}
              <em>{' '}{tx('contro')}{' '}</em>
              {factions[game.oppFaction].name}
            </p>

            {detail ? (
              <>
                <div className="pf-detail-stats">
                  <div><b>{detail.turns}</b><span>{tx('Turni')}</span></div>
                  <div><b>{tx(detail.best)}</b><span>{tx('Mano migliore')}</span></div>
                  <div>
                    <b>{detail.lifeMine.toLocaleString(locale())} / {detail.lifeOpp.toLocaleString(locale())}</b>
                    <span>{tx('Vita finale tua / sua')}</span>
                  </div>
                </div>

                <span className="pf-label">{tx('Turni')}</span>
                <div className="pf-turns">
                  <table>
                    <thead>
                      <tr><th>{tx('Turno')}</th><th>{tx('Tua mano')}</th><th>{tx('Avversario')}</th></tr>
                    </thead>
                    <tbody>
                      {detail.turnHands.map(([mine, theirs], i) => (
                        <tr key={i}>
                          <td>{i + 1}</td>
                          <td>{tx(mine)}</td>
                          <td>{tx(theirs)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <div className="pf-turns pf-turns--vuoto" aria-live="polite">
                {error ? (
                  <p className="pf-avviso pf-avviso--errore" role="alert">
                    {error}
                    {!gone && (
                      <>
                        {' '}
                        <button type="button" onClick={() => setAttempt((a) => a + 1)}>{tx('Riprova')}</button>
                      </>
                    )}
                  </p>
                ) : (
                  loading && <p className="pf-avviso">{tx('Il motore rigioca la partita per leggerne i turni…')}</p>
                )}
              </div>
            )}
          </>
        )}

        <p className="pf-note">{tx('Ogni partita è deterministica: con il codice della serie si può rivedere esattamente com\'è andata.')}</p>
        <div className="pf-code">
          <code>{code}</code>
          <button type="button" onClick={copyCode}>{copied ? tx('Copiato') : tx('Copia codice')}</button>
        </div>
        {replayError && <p className="pf-avviso pf-avviso--errore" role="alert">{replayError}</p>}
        <button type="button" className="q-btn q-btn--argento" disabled={replayLoading || gone} aria-busy={replayLoading} onClick={() => void openReplay()}>
          <span className="q-btn__in">{replayLoading ? tx('Preparo il replay…') : tx('Guarda il replay · Partita {0}', game?.n ?? 1)}</span>
        </button>
        <button type="button" className="q-btn q-btn--acciaio pf-spiega" onClick={explain}>
          <span className="q-btn__in">{tx('Spiega questa partita')}</span>
        </button>
      </div>
      {replay && <BattleScreen key={replay.id} series={replay} startGame={game?.n} onClose={() => setReplay(null)} onOpenMatches={() => {}} />}
    </section>
  )
}
