import type { GameCard } from '../../types/deck'
import AbilityButton from './AbilityButton'
import { tx } from '../../lib/i18n'

/** Gli effetti di una carta per esteso, accanto alla carta (Collezione e carta ingrandita). */
export default function AbilityList({ card }: { card: GameCard }) {
  const abilities = card.abilities ?? []
  const missing = card.untextedAbilities ?? 0
  return (
    <div className="q-effetti">
      <h3 className="q-effetti__titolo">{tx('Effetti')}</h3>
      {abilities.length > 0 && (
        <ul>
          {abilities.map((a) => (
            <li key={a.id}>
              {!a.free && <AbilityButton ability={a}>{a.name}</AbilityButton>}
              <span>{a.text}</span>
              {a.free && !!a.related?.length && (
                <span className="q-effetti__parole">
                  {a.related.map((r) => (
                    <AbilityButton key={r.id} ability={r}>{r.name}</AbilityButton>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {missing > 0 && <p>{abilities.length > 0 ? tx('Questa carta ha anche un altro effetto, la cui descrizione non è ancora disponibile.') : tx('La descrizione di questo effetto non è ancora disponibile.')}</p>}
      {abilities.length === 0 && missing === 0 && <p>{tx('Questa carta non ha effetti.')}</p>}
    </div>
  )
}
