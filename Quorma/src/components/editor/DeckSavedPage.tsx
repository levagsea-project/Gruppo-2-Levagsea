import { useEffect, useState, type CSSProperties } from 'react'
import type { DeckDetail } from '../../types/deck'
import { factions } from '../../data/factions'
import { GENERIC } from '../../lib/api'
import { getDeck, setDefenseDeck, statsOf } from '../../lib/decks'
import CurrencyBar from '../layout/CurrencyBar'
import PageTitle from '../layout/PageTitle'
import '../../styles/editor.css'
import { tx } from '../../lib/i18n'

type Props = {
  deckId: string
  saved: DeckDetail | null // il mazzo appena salvato (evita di rileggerlo); null = leggilo dal backend
  onPlay: () => void
  onEdit: (deck: DeckDetail) => void
  onBack: () => void
  onDefenseChanged: () => void // dopo "Usa come mazzo di difesa": rileggere mazzi e "posso giocare?"
}

const Star = () => (
  <svg className="q-stella" aria-hidden="true" viewBox="0 0 20 28">
    <path d="M10 0l2.2 11.6L20 14l-7.8 2.4L10 28l-2.2-11.6L0 14l7.8-2.4z" fill="#8FD6DB" />
  </svg>
)

// Riepilogo del mazzo appena salvato, dal design "Pagina-Mazzi-Salvato": scatola del mazzo, conteggi, azioni.
// In più rispetto al design: "Usa come mazzo di difesa" (POST /decks/{id}/defense), che serve per poter giocare.
// La scelta della copertina del design non c'è: il backend non salva una copertina.
export default function DeckSavedPage({ deckId, saved, onPlay, onEdit, onBack, onDefenseChanged }: Props) {
  const [deck, setDeck] = useState<DeckDetail | null>(saved)
  const [loadError, setLoadError] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (saved) return
    let current = true
    getDeck(deckId)
      .then((d) => current && setDeck(d))
      .catch((err: unknown) => current && setLoadError(err instanceof Error ? err.message : GENERIC))
    return () => {
      current = false
    }
  }, [deckId, saved])

  async function makeDefense() {
    if (!deck || busy) return
    setBusy(true)
    setError('')
    try {
      setDeck(await setDefenseDeck(deck.id))
      onDefenseChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : GENERIC)
    } finally {
      setBusy(false)
    }
  }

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
  const status = deck.outdated
    ? tx('Il mazzo è obsoleto per il pool di carte attuale: modificalo per usarlo.')
    : deck.defense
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
                <span className="k-arte" style={{ backgroundImage: `url(${faction.cover})`, backgroundPosition: faction.coverFocus }} />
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

          {!deck.defense && !deck.outdated && (
            <div className="saved-difesa">
              <p>
                {tx('Per giocare ti serve un mazzo di difesa valido per ogni fazione. Puoi usare questo come mazzo di difesa della {0}: sostituirà quello attuale, se c’è.', faction.name)}
              </p>
              <button type="button" className="q-btn q-btn--argento" onClick={makeDefense} aria-disabled={busy}>
                <span className="q-btn__in">{busy ? tx('Attendi…') : tx('Usa come mazzo di difesa')}</span>
              </button>
            </div>
          )}
          {error && <p className="m-regola m-regola--errore" role="alert">{error}</p>}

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
