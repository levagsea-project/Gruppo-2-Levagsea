import { useEffect, useEffectEvent, useState, type CSSProperties } from 'react'
import type { Deck, DeckDetail } from '../../types/deck'
import { factions } from '../../data/factions'
import { ApiError, GENERIC } from '../../lib/api'
import { getDeck, statsOf } from '../../lib/decks'
import DefenseSwitch from '../decks/DefenseSwitch'
import CurrencyBar from '../layout/CurrencyBar'
import PageTitle from '../layout/PageTitle'
import '../../styles/editor.css'
import { tx } from '../../lib/i18n'
import DeckCover from '../decks/DeckCover'

type Props = {
  deckId: string
  /** il mazzo appena salvato (evita di rileggerlo); null = leggilo dal backend */
  saved: DeckDetail | null
  onPlay: () => void
  onEdit: (deck: DeckDetail) => void
  onBack: () => void
  /** il mazzo non esiste più (eliminato, o di un altro giocatore): si torna ai Mazzi */
  onGone: () => void
  decks: Deck[]
  onSetDefense: (id: string) => Promise<void>
}

const Star = () => (
  <svg className="q-stella" aria-hidden="true" viewBox="0 0 20 28">
    <path d="M10 0l2.2 11.6L20 14l-7.8 2.4L10 28l-2.2-11.6L0 14l7.8-2.4z" fill="#8FD6DB" />
  </svg>
)

/**
 * Riepilogo del mazzo appena salvato, dal design "Pagina-Mazzi-Salvato": scatola del mazzo, conteggi, azioni.
 * In più rispetto al design: l'interruttore Attacco / Difesa, perché per giocare serve un mazzo di difesa per fazione.
 * La scelta della copertina del design non c'è: il backend non salva una copertina.
 */
export default function DeckSavedPage({ deckId, saved, onPlay, onEdit, onBack, onGone, decks, onSetDefense }: Props) {
  const [deck, setDeck] = useState<DeckDetail | null>(saved)
  const [loadError, setLoadError] = useState('')
  const gone = useEffectEvent(onGone)

  useEffect(() => {
    if (saved) return
    let current = true
    getDeck(deckId)
      .then((d) => current && setDeck(d))
      .catch((err: unknown) => {
        if (!current) return
        if (err instanceof ApiError && err.status === 404) gone()
        else setLoadError(err instanceof Error ? err.message : GENERIC)
      })
    return () => {
      current = false
    }
  }, [deckId, saved])

  if (!deck) {
    return (
      <main className="page saved-page">
        <PageTitle title={tx('MAZZO SALVATO')} subtitle="" />
        <p className={loadError ? 'decks-avviso decks-avviso--errore' : 'deck-empty'} role={loadError ? 'alert' : undefined}>
          {loadError || tx('Caricamento del mazzo…')}
        </p>
      </main>
    )
  }

  const faction = factions[deck.faction]
  const stats = statsOf(deck.cardList)
  const defense = decks.find((d) => d.id === deck.id)?.defense ?? deck.defense // la lista segue i cambi di ruolo
  const status = deck.outdated
    ? tx('Il mazzo è obsoleto per il pool di carte attuale: modificalo per usarlo.')
    : defense
      ? tx('Il mazzo rispetta tutte le regole ed è il tuo mazzo di difesa della {0}.', faction.name)
      : tx('Il mazzo rispetta tutte le regole ed è pronto per giocare.')

  return (
    <main className="page saved-page">
      <CurrencyBar />
      <PageTitle title={tx('MAZZO SALVATO')} subtitle={`${deck.name} · ${faction.name}`.toUpperCase()} />

      <div className="saved-corpo">
        {/* la stessa scatola della pagina Mazzi (k-*, decks.css) */}
        <div className="saved-carta">
          <div className="k-mazzo" style={{ '--f': faction.tint, '--ft': faction.tintText } as CSSProperties}>
            <span className="k-scatola" role="img" aria-label={tx('{0}, {1}: copertina del mazzo', deck.name, faction.name)}>
              <span className="k-fronte">
                <DeckCover deckId={deck.id} faction={deck.faction} sizes="300px" />
              </span>
            </span>
            <span className="k-targa">
              <span className="k-nome" title={deck.name}>{deck.name}</span>
              <span className="k-fazione">{faction.name}</span>
            </span>
          </div>
        </div>

        <div className="saved-dati">
          <p className={`m-regola saved-stato ${deck.outdated ? 'm-regola--off' : 'm-ok'}`} aria-live="polite">{status}</p>

          <div className="saved-conte">
            <span className="m-conta"><b>{deck.cards}</b><small>{tx('Carte')}</small></span>
            <span className="m-conta"><b>{stats.creatures}</b><small>{tx('Creature')}</small></span>
            <span className="m-conta"><b>{stats.spells}</b><small>{tx('Magie / Equip.')}</small></span>
            <span className="m-conta">
              <b>{stats.suits.map((s) => s.value).join(' · ')}</b>
              <small>{stats.suits.map((s) => s.name).join(' · ')}</small>
            </span>
          </div>

          <span className="q-divisorio" />

          <DefenseSwitch deck={{ ...deck, defense }} decks={decks} onSetDefense={onSetDefense} />

          <div className="saved-azioni">
            {!deck.outdated && (
              <button type="button" className="q-btn q-btn--sigillo" onClick={onPlay}>
                <span className="q-btn__in">
                  <Star />
                  {tx('Gioca con questo mazzo')}
                </span>
                <span className="q-borchia q-borchia--w" aria-hidden="true" />
                <span className="q-borchia q-borchia--e" aria-hidden="true" />
              </button>
            )}
            <button type="button" className="q-btn q-btn--acciaio" onClick={() => onEdit(deck)}>
              <span className="q-btn__in">{tx('Modifica')}</span>
            </button>
            <button type="button" className="q-btn q-btn--acciaio" onClick={onBack}>
              <span className="q-btn__in">{tx('Torna ai mazzi')}</span>
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}
