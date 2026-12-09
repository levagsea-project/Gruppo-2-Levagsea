import { Fragment } from 'react'
import { cardArt, supportFrame } from '../../data/cardArt'
import { factions } from '../../data/factions'
import { abilityFront, frontParts } from '../../lib/cardAbilities'
import type { GameCard } from '../../types/deck'
import AbilityButton from './AbilityButton'
import '../../styles/card-frame.css'
import { tx, txAll } from '../../lib/i18n'
import CardName from './CardName'

type Props = {
  card: GameCard
  className?: string
  /** larghezza a cui viene mostrata, per scegliere la cornice da 400 o da 800px */
  sizes?: string
  /** parole chiave premibili: solo se la carta non sta dentro un altro bottone */
  interactive?: boolean
}

const KIND = txAll({ SPELL: { letter: 'M', name: 'Magia' }, EQUIPMENT: { letter: 'E', name: 'Equipaggiamento' } } as const)

/** La lore arriva come «citazione» — fonte: la fonte va su una riga sua, come nei prototipi delle carte. */
const splitLore = (text: string) => {
  const i = text.lastIndexOf(' — ')
  return i > 0 ? { quote: text.slice(0, i), source: text.slice(i + 1) } : { quote: text, source: null }
}

/**
 * Una magia o un equipaggiamento con la sua cornice (una per tipo, data/cardArt.ts): come CreatureCard,
 * la cornice ha la finestra dell'illustrazione trasparente e i testi sono HTML nelle sue caselle:
 * nome in alto, fazione | tipo nella fascia, lore nella casella grande, effetto in quella in basso.
 * Le misure sono in percentuale della carta (card-frame.css). Sotto i 140px il nome non si legge:
 * lo scrive sotto la carta chi la mostra (vedi EditorCard).
 */
export default function SupportCard({ card, className = '', sizes = '160px', interactive = false }: Props) {
  const kind = card.kind === 'SPELL' ? 'SPELL' : 'EQUIPMENT'
  const frame = supportFrame(kind)
  const art = cardArt(card.code)
  const lore = card.flavour ? splitLore(card.flavour) : null

  return (
    <span className={`q-cs q-cs--${kind === 'SPELL' ? 'magia' : 'equip'} ${className}`} title={`${card.name} · ${KIND[kind].name}`}>
      <span className="q-cs__arte">
        {art ? (
          <img className="q-cf__img" src={art.src} srcSet={art.srcSet} sizes={sizes} alt={tx('Illustrazione di {0}', card.name)} draggable={false} decoding="async" loading="lazy" />
        ) : (
          <span className="q-cf__vuoto" aria-hidden="true">
            <span className="q-cf__vuoto-rango">{KIND[kind].letter}</span>
          </span>
        )}
      </span>
      <img className="q-cf__cornice" src={frame.src} srcSet={frame.srcSet} sizes={sizes} alt="" draggable={false} decoding="async" loading="lazy" />

      <span className="q-cs__nome" lang={card.textLocale}><CardName name={card.name} /></span>
      <span className="q-cs__barra">
        <span>{factions[card.faction].name}</span>
        <span>{KIND[kind].name}</span>
      </span>
      {lore && (
        <span className="q-cs__lore" lang={card.textLocale}>
          <span className="q-cs__citazione">{lore.quote}</span>
          {lore.source && <span className="q-cs__fonte">{lore.source}</span>}
        </span>
      )}
      {!!card.abilities?.length && (
        <span className="q-cs__effetto">
          {interactive
            ? frontParts(card.abilities).map((part, i) => (
                <Fragment key={part.ability.id}>
                  {i > 0 && ' · '}
                  {part.label && <AbilityButton ability={part.ability} className="q-cf__voce">{part.label}</AbilityButton>}
                  {part.label && part.detail && ': '}
                  {part.detail}
                </Fragment>
              ))
            : abilityFront(card.abilities)}
        </span>
      )}
      {/* nelle griglie, sotto i 220px: nella casella dell'effetto solo il nome della prima abilità e quante altre ce ne sono */}
      {!!card.abilities?.length && (
        <span className="q-cs__abilita" aria-hidden="true">
          <span>{card.abilities[0].free ? tx('Effetto') : card.abilities[0].name}</span>
          {card.abilities.length > 1 && <b>+{card.abilities.length - 1}</b>}
        </span>
      )}
    </span>
  )
}
