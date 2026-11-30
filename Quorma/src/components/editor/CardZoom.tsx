import { TIER_NAMES } from '../../data/cardArt'
import { SUIT_NAMES, creatureTier, rankLabel } from '../../lib/cards'
import type { OwnedCard } from '../../types/deck'
import AbilityList from '../cards/AbilityList'
import CreatureCard from '../cards/CreatureCard'
import ZoomDialog from '../cards/ZoomDialog'
import type { CardState } from './EditorCard'
import { tx, txAll } from '../../lib/i18n'

type Props = { card: OwnedCard; state: CardState; reason: string; onToggle: () => void; onClose: () => void }

const KIND_LETTER = { SPELL: 'M', EQUIPMENT: 'E' } as const
const KIND_NAME = txAll({ SPELL: 'Magia', EQUIPMENT: 'Equipaggiamento' } as const)

// La carta ingrandita: si apre con la pressione lunga sulla carta (telefono) o con la lente (EditorCard).
// Mostra la carta a grandezza piena, quello che sulla carta piccola non si legge, e il bottone per aggiungerla
// o toglierla dal mazzo: lo stato si aggiorna senza chiudere la finestra.
export default function CardZoom({ card, state, reason, onToggle, onClose }: Props) {
  const creature = card.kind === 'CREATURE'

  const kindLine = creature
    ? tx('{0} di {1} · {2}', rankLabel(card.rank), SUIT_NAMES[card.suit!], TIER_NAMES[creatureTier(card.rank)])
    : KIND_NAME[card.kind as 'SPELL']

  return (
    <ZoomDialog labelledBy="e-zoom-nome" onClose={onClose}>
      <div className="e-zoom__carta">
        {creature ? (
          <CreatureCard card={card} sizes="(max-width: 767px) 80vw, 380px" interactive />
        ) : (
          <span className="q-cg e-zoom__mini">
            <span className="q-cg__campo q-cg__arte e-arte">
              <span className="e-arte__rango">{KIND_LETTER[card.kind as 'SPELL']}</span>
            </span>
            <span className="q-cg__campo q-cg__targa">
              <span className="q-cg__nome">{card.name}</span>
              <span className="q-cg__sotto">{KIND_NAME[card.kind as 'SPELL']}</span>
            </span>
          </span>
        )}
      </div>

      <div className="e-zoom__info">
        <h2 id="e-zoom-nome" lang={card.textLocale}>{card.name}</h2>
        <p className="e-zoom__tipo">
          {kindLine}
          {creature && card.subfaction && <span> · {card.subfaction}</span>}
        </p>
        <AbilityList card={card} />
        {card.flavour && (
          <blockquote className="e-zoom__colore" lang={card.textLocale}>
            {card.flavour}
          </blockquote>
        )}
        {card.sets.length > 0 && <p className="e-zoom__set">{card.sets.map((x) => x.name).join(' · ')}</p>}
        {state === 'bloccata' ? (
          <p className="e-zoom__motivo">{reason}</p>
        ) : (
          <button type="button" className={`q-btn ${state === 'dentro' ? 'q-btn--acciaio' : 'q-btn--argento'}`} onClick={onToggle}>
            <span className="q-btn__in">{state === 'dentro' ? tx('Togli dal mazzo') : tx('Aggiungi al mazzo')}</span>
          </button>
        )}
      </div>
    </ZoomDialog>
  )
}
