import type { CSSProperties } from 'react'
import { factions } from '../../data/factions'
import { formatNewsDate } from '../../data/news'
import { useNews } from '../../lib/news'
import { DefenseList } from '../home/DefenseCard'
import { defenseMeta, defenseRows } from '../../lib/defense'
import type { Page } from '../../data/navItems'
import { useCurrentPlayer } from '../../data/player'
import type { LoadState } from '../../hooks/useDecks'
import type { PlayNotice } from '../../hooks/usePlayStatus'
import type { Deck } from '../../types/deck'
import { resultLabel, type Series } from '../../data/profile'
import { formatWhen, modeLabel } from '../../lib/matches'
import { tx, txAll } from '../../lib/i18n'

const Star = () => (
  <svg className="q-stella" aria-hidden="true" viewBox="0 0 20 28">
    <path d="M10 0l2.2 11.6L20 14l-7.8 2.4L10 28l-2.2-11.6L0 14l7.8-2.4z" fill="#8FD6DB" />
  </svg>
)

// Titolo di sezione con la linea azzurra; id serve ad aria-labelledby della sezione.
function Marker({ id, title }: { id: string; title: string }) {
  return (
    <div className="q-marker">
      <h2 id={id} className="q-marker__title">{title}</h2>
      <span className="q-marker__line" aria-hidden="true" />
    </div>
  )
}

type Props = {
  decks: Deck[]
  lastDeck: Deck | null
  /** caricamento dei mazzi: finché non è "ready" non sappiamo se ne hai */
  decksState: LoadState
  onRetry: () => void
  /** perché non si può ancora giocare (mostrato solo se non è "info") */
  notice: PlayNotice
  onNoticeAction: (action: NonNullable<PlayNotice['action']>) => void
  onNavigate: (page: Page) => void
  /** ultima serie giocata */
  latestSeries: Series | null
  /** profilo, scheda Partite */
  onOpenMatches: () => void
}

const ACTION_LABEL: Record<NonNullable<PlayNotice['action']>, string> = txAll({ mazzi: 'Vai ai mazzi', riprova: 'Riprova' })

/**
 * Home su telefono: lo stesso contenuto della Home su desktop (mazzo e GIOCA, mazzi di difesa, ultima serie, news),
 * in colonna, con in fondo le scorciatoie che su desktop stanno nella barra laterale.
 */
export default function MobileHome({ decks, lastDeck, decksState, onRetry, notice, onNoticeAction, onNavigate, latestSeries, onOpenMatches }: Props) {
  const action = notice.action
  const player = useCurrentPlayer()
  const news = useNews()
  const faction = lastDeck ? factions[lastDeck.faction] : factions.artificiali
  const ready = decksState === 'ready'
  const defense = defenseRows(decks)
  const defenseReady = defense.filter((r) => r.tone === 'ok').length

  // Testi della card in alto: caricamento, errore, mazzo scelto oppure nessun mazzo.
  const label = !ready ? tx('Mazzi') : lastDeck ? tx('Mazzo selezionato') : tx('Nessun mazzo')
  const title = decksState === 'loading' ? tx('Caricamento…') : decksState === 'error' ? tx('Mazzi non disponibili') : lastDeck ? lastDeck.name : tx('Il tuo primo mazzo')
  const sub =
    decksState === 'loading'
      ? tx('Sto leggendo i tuoi mazzi')
      : decksState === 'error'
        ? tx('Non riesco a caricarli: riprova')
        : lastDeck
          ? `${faction.name} · ${lastDeck.cards} / ${lastDeck.maxCards}`
          : tx('Scegli una fazione e costruiscilo')

  return (
    <div className="home-mobile">
      <div className="mb-targa">
        <h1>{tx('Bentornato')}</h1>
        <span className="mb-nome">{player.name}</span>
      </div>

      {/* Riprendi a giocare: il mazzo scelto, oppure l'invito a crearne uno */}
      <section className="q-tela q-tela--arco q-carta q-acceso" style={{ '--arte-h': '190px' } as CSSProperties} aria-labelledby="h-gioca" aria-busy={decksState === 'loading'}>
        <div className="q-tela__in">
          <span className="q-carta__arte" style={{ backgroundImage: `url(${faction.cover})`, backgroundPosition: faction.coverFocus }} />
          <span className="q-divisorio" />
          <div className="mbh-gioca">
            <div className="mbh-mazzo" aria-live="polite">
              <span className="mb-etichetta">{label}</span>
              <h2 id="h-gioca">{title}</h2>
              <span className="mbh-sotto">{sub}</span>
              {ready && lastDeck && notice.tone !== 'info' && (
                <span className="mbh-avviso">
                  {notice.text}
                  {action && (
                    <button type="button" className="play-hint__azione" onClick={() => onNoticeAction(action)}>
                      {ACTION_LABEL[action]}
                    </button>
                  )}
                </span>
              )}
            </div>
            {/* Mentre arrivano i mazzi si tiene il posto del pulsante: quando compare, la pagina sotto non salta */}
            {decksState === 'loading' && <span className="mbh-segnaposto" aria-hidden="true" />}
            {decksState === 'error' && (
              <button type="button" className="q-btn q-btn--argento" onClick={onRetry}>
                <span className="q-btn__in">{tx('Riprova')}</span>
              </button>
            )}
            {ready && lastDeck && (
              <button type="button" className="q-btn q-btn--sigillo" onClick={() => onNavigate('gioca')}>
                <span className="q-btn__in">
                  <Star />
                  {tx('Gioca')}
                </span>
                <span className="q-borchia q-borchia--w" />
                <span className="q-borchia q-borchia--e" />
              </button>
            )}
            {ready && !lastDeck && (
              <button type="button" className="q-btn q-btn--argento" onClick={() => onNavigate('nuovo-mazzo')}>
                <span className="q-btn__in">{tx('Crea mazzo')}</span>
              </button>
            )}
          </div>
        </div>
        <span className="q-borchia q-borchia--n" aria-hidden="true" />
      </section>

      <section className="mbh-sezione" aria-labelledby="h-difesa">
        <Marker id="h-difesa" title={tx('Mazzi di difesa')} />
        <div className="q-tela">
          <div className="q-tela__in mbh-difesa">
            <span className={`mbh-difesa__meta${ready && defenseReady < 2 ? ' mbh-difesa__meta--brace' : ''}`}>{defenseMeta(defense, decksState)}</span>
            {ready ? (
              <DefenseList rows={defense} />
            ) : (
              <p className={`mbh-difesa__testo${decksState === 'loading' ? ' mbh-difesa__testo--attesa' : ''}`}>{decksState === 'loading' ? tx('Sto leggendo i tuoi mazzi.') : tx('Non riesco a caricare i tuoi mazzi.')}</p>
            )}
            <button type="button" className="play-hint__azione mbh-difesa__azione" onClick={() => onNavigate('mazzi')}>
              {tx('Gestisci mazzi')}
              <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14" />
                <path d="m13 6 6 6-6 6" />
              </svg>
            </button>
          </div>
        </div>
      </section>

      <section className="mbh-sezione" aria-labelledby="h-partite">
        <Marker id="h-partite" title={tx('Ultima serie')} />
        <div className="q-tela">
          {latestSeries ? (
            // L'ultima serie: tocca per vederla nel profilo
            <button type="button" className="q-tela__in mbh-partita mbh-partita--link" onClick={onOpenMatches}>
              <span className={`mbh-esito is-${latestSeries.result}`}>{resultLabel[latestSeries.result]}</span>
              <span className="mbh-avversario">
                <span>{tx('contro {0}', latestSeries.opponent)}</span>
                <small>{modeLabel(latestSeries)} · {latestSeries.won}–{latestSeries.lost} · {formatWhen(latestSeries.finishedAt)}</small>
              </span>
              <svg className="mbh-freccia" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </button>
          ) : (
            <div className="q-tela__in mbh-partita">
              <span className="mbh-avversario">
                <span>{tx('Nessuna partita giocata')}</span>
                <small>{tx('Qui vedrai l\'esito della tua ultima serie.')}</small>
              </span>
            </div>
          )}
        </div>
      </section>

      {news.length > 0 && (
        <section className="mbh-sezione" aria-labelledby="h-news">
          <Marker id="h-news" title={tx('News')} />
          <div className="q-tela">
            <ul className="q-tela__in news mbh-news">
              {[...news].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).map((n) => (
                <li key={n.id} className="news__voce">
                  <time className="news__data" dateTime={n.date}>{formatNewsDate(n.date)}</time>
                  <span className="news__titolo" lang={n.lang}>{n.title}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="mbh-scorciatoie" aria-label={tx('Scorciatoie')}>
        <button type="button" className="q-btn q-btn--acciaio" onClick={() => onNavigate('negozio')}>
          <span className="q-btn__in">{tx('Negozio')}</span>
        </button>
        <button type="button" className="q-btn q-btn--acciaio" onClick={() => onNavigate('regole')}>
          <span className="q-btn__in">{tx('Regole')}</span>
        </button>
      </section>
    </div>
  )
}
