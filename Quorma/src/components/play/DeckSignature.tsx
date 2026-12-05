import { useDeckStats } from '../../hooks/useDeckStats'
import { tx } from '../../lib/i18n'

// La firma di un mazzo sulla sua carta in Gioca: le creature per seme e quante creature, magie ed equipaggiamenti contiene.
// Finché i conteggi non arrivano lo spazio resta riservato; se la lettura fallisce la carta mostra solo nome ed etichetta.
export default function DeckSignature({ deckId }: { deckId: string }) {
  const { stats, failed } = useDeckStats(deckId)
  if (failed) return null
  if (!stats) return <span className="play-firma play-firma--attesa" aria-hidden="true" />

  const total = tx('{0} creature, {1} magie, {2} equipaggiamenti', stats.creatures, stats.magic, stats.equipment)
  return (
    <span className="play-firma">
      <span className="sr-only">
        {stats.suits.map((s) => `${s.name} ${s.value}`).join(', ')}. {total}.
      </span>
      <span className="play-firma__semi" aria-hidden="true">
        {stats.suits.map((s) => (
          <span key={s.name} className="play-firma__seme" title={tx('{0}: {1} creature', s.name, s.value)}>
            <span className={`deck-seme deck-seme--${s.name.toLowerCase()}`} />
            {s.value}
          </span>
        ))}
      </span>
      <span className="play-firma__tipi" aria-hidden="true" title={total}>
        {tx('{0} Cr · {1} Ma · {2} Eq', stats.creatures, stats.magic, stats.equipment)}
      </span>
    </span>
  )
}
