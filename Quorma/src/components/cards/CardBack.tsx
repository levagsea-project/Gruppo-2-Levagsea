import { cardBackFrame, supportBack } from '../../data/cardArt'
import { SUIT_NAMES, creatureTier } from '../../lib/cards'
import type { GameCard } from '../../types/deck'
import { tx } from '../../lib/i18n'
import CardName from './CardName'

/**
 * Il retro di una carta. Creature: la cornice del loro Tier con seme, nome e lore nel riquadro; le misure sono in
 * percentuale della carta, i testi in cqw: funziona a qualsiasi larghezza.
 * Magie ed equipaggiamenti: il retro del loro tipo, solo il simbolo (la lore sta già sul fronte).
 */
export default function CardBack({ card, sizes = '300px' }: { card: GameCard; sizes?: string }) {
  if (card.kind !== 'CREATURE') {
    const back = supportBack(card.kind)
    return (
      <span className="q-retro">
        <img className="q-retro__cornice" src={back.src} srcSet={back.srcSet} sizes={sizes} alt="" draggable={false} decoding="async" loading="lazy" />
      </span>
    )
  }
  const frame = cardBackFrame(creatureTier(card.rank))
  const line = [card.suit && SUIT_NAMES[card.suit], card.subfaction].filter(Boolean).join(' · ')

  return (
    <span className="q-retro">
      <img className="q-retro__cornice" src={frame.src} srcSet={frame.srcSet} sizes={sizes} alt="" draggable={false} decoding="async" loading="lazy" />
      <span className="q-retro__testo">
        <span className="q-retro__sopra">{line}</span>
        <span className="q-retro__nome" lang={card.textLocale}><CardName name={card.name} /></span>
        <span className="q-retro__lore" lang={card.textLocale}>{card.flavour ?? tx('Questa carta non ha ancora un testo.')}</span>
      </span>
    </span>
  )
}
