import type { FactionId } from '../../types/deck'
import { factions } from '../../data/factions'
import { useDeckCover } from '../../lib/deckCover'
import CardFace from '../cards/CardFace'

type Props = { deckId: string; faction: FactionId; sizes?: string }

/**
 * Il fronte della scatola di un mazzo (dentro .k-fronte): una carta del mazzo, intera, come copertina (lib/deckCover.ts).
 * Finché le carte non arrivano il fronte resta scuro; se non si possono leggere, l'illustrazione della fazione.
 */
export default function DeckCover({ deckId, faction, sizes = '200px' }: Props) {
  const card = useDeckCover(deckId)
  if (card === undefined) return <span className="k-arte" />
  if (card === null) {
    const f = factions[faction]
    return <span className="k-arte" style={{ backgroundImage: `url(${f.coverSmall})`, backgroundPosition: f.coverFocus }} />
  }
  return (
    <span className="k-arte k-carta">
      {/* la sagoma: un fondo scuro con gli angoli smussati delle creature, sotto la carta (decks.css) */}
      <span className="k-carta__sagoma">
        <CardFace card={card} sizes={sizes} />
      </span>
    </span>
  )
}
