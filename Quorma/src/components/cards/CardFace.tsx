import type { GameCard } from '../../types/deck'
import CreatureCard from './CreatureCard'
import SupportCard from './SupportCard'

/**
 * Il fronte di una carta: le creature con la cornice del Tier, magie ed equipaggiamenti con la cornice del loro tipo.
 */
export default function CardFace({ card, sizes }: { card: GameCard; sizes?: string }) {
  if (card.kind === 'CREATURE') return <CreatureCard card={card} sizes={sizes} />
  return <SupportCard card={card} sizes={sizes} />
}
