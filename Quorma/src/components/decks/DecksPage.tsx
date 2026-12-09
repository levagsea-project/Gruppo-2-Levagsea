import type { Deck } from '../../types/deck'
import type { LoadState } from '../../hooks/useDecks'
import CurrencyBar from '../layout/CurrencyBar'
import PageTitle from '../layout/PageTitle'
import DeckGrid from './DeckGrid'
import DeckDetails from './DeckDetails'
import { tx } from '../../lib/i18n'

type Props = {
  decks: Deck[]
  /** caricamento della lista dal backend */
  state: LoadState
  error: string
  onRetry: () => void
  selected: Deck | null
  onSelect: (id: string) => void
  onEdit: (deck: Deck) => void
  onDuplicate: (deck: Deck) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onSetDefense: (id: string) => Promise<void>
  onNewDeck: () => void
  onPlay: () => void
}

/**
 * Pagina Mazzi, dal design "Pagina-Mazzi": titolo con il numero di mazzi, scatole a sinistra, dettagli a destra.
 * Larghezze (styles/decks.css): pannello 290px sotto i 1280, 330px fino a 1599, 360px oltre; le colonne di carte
 * si adattano allo spazio. La pagina scorre se i mazzi non ci stanno, il pannello resta fermo.
 */
export default function DecksPage({ decks, state, error, onRetry, selected, onSelect, onEdit, onDuplicate, onDelete, onSetDefense, onNewDeck, onPlay }: Props) {
  const outdated = decks.filter((d) => d.outdated).length

  return (
    <main className="page decks-page">
      <CurrencyBar />
      <PageTitle title={tx('MAZZI')} subtitle={state === 'ready' ? (decks.length === 1 ? tx('1 mazzo') : tx('{0} mazzi', decks.length)) : tx('I tuoi mazzi')} />

      <div className="decks-body">
        <section className="decks-lista" aria-label={tx('I tuoi mazzi')}>

          <div aria-live="polite">
            {state === 'loading' && <p className="decks-avviso">{tx('Caricamento dei mazzi…')}</p>}
            {state === 'error' && (
              <p className="decks-avviso decks-avviso--errore" role="alert">
                {error || tx('Impossibile caricare i mazzi.')}
                <button type="button" onClick={onRetry}>{tx('Riprova')}</button>
              </p>
            )}
            {state === 'ready' && outdated > 0 && (
              <p className="decks-avviso decks-avviso--errore">
                {tx('{0}: il pool di carte è cambiato, modificali per usarli di nuovo.', outdated === 1 ? tx('Un mazzo è obsoleto') : tx('{0} mazzi sono obsoleti', outdated))}
              </p>
            )}
          </div>

          <DeckGrid
            decks={decks}
            selectedId={selected?.id}
            onSelect={onSelect}
            onNewDeck={onNewDeck}
          />
        </section>

        <DeckDetails deck={selected} decks={decks} onPlay={onPlay} onEdit={onEdit} onDuplicate={onDuplicate} onDelete={onDelete} onSetDefense={onSetDefense} />
      </div>
    </main>
  )
}
