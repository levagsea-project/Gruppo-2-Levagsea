import { nameParts } from '../../lib/cards'

/**
 * Il nome di una carta con il soprannome davanti e la sigla dopo, più piccola: «MER-6B-N04-097-03 «Replica»»
 * diventa «Replica MER-6B-N04-097-03», così se il nome non sta tutto si perde la coda della sigla, non il soprannome.
 * stacked: la sigla va a capo sotto il soprannome (titolo dello zoom). Il nome intero resta nel title della carta.
 */
export default function CardName({ name, stacked = false }: { name: string; stacked?: boolean }) {
  const { main, code } = nameParts(name)
  if (!code) return <>{name}</>
  return (
    <>
      <span className="q-nome__main">{main}</span>{' '}
      <span className={`q-nome__sigla${stacked ? ' q-nome__sigla--sotto' : ''}`}>{code}</span>
    </>
  )
}
