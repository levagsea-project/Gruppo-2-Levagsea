import { Fragment } from 'react'
import { useDeckStats } from '../../hooks/useDeckStats'
import { tx } from '../../lib/i18n'

/**
 * La composizione di un mazzo sulla sua carta in Gioca, a parole: «25 creature · 6 magie · 1 equip.».
 * Le creature per seme stanno nella pagina Mazzi: qui si sceglie con quale mazzo giocare, non come è fatto.
 * Finché i conteggi non arrivano lo spazio resta riservato; se la lettura fallisce la carta mostra solo nome ed etichetta.
 */
export default function DeckSignature({ deckId }: { deckId: string }) {
  const { stats, failed } = useDeckStats(deckId)
  if (failed) return null
  if (!stats) return <span className="play-firma play-firma--attesa" aria-hidden="true" />

  const parts = [
    stats.creatures === 1 ? tx('1 creatura') : tx('{0} creature', stats.creatures),
    stats.magic === 1 ? tx('1 magia') : tx('{0} magie', stats.magic),
    tx('{0} equip.', stats.equipment),
  ]
  return (
    <span className="play-firma">
      {/* si va a capo solo tra una voce e l'altra: «25 creature ·» / «6 magie · 1 equip.» */}
      <span aria-hidden="true">
        {parts.map((t, i) => (
          <Fragment key={i}>
            {i > 0 && ' '}
            <span className="play-firma__voce">{i < parts.length - 1 ? `${t} ·` : t}</span>
          </Fragment>
        ))}
      </span>
      <span className="sr-only">{tx('{0} creature, {1} magie, {2} equipaggiamenti', stats.creatures, stats.magic, stats.equipment)}</span>
    </span>
  )
}
