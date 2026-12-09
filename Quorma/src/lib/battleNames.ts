// Nomi di carte e abilità per il racconto della battaglia: il log del motore ha solo i codici.
// Si caricano all'apertura della battaglia, per non appesantire il resto del sito. Una carta di un set non presente
// qui resta riconoscibile da rango e seme.
import { label } from './api'
import type { AbilityText } from './cardAbilities'
import { getLang } from './i18n'

/**
 * cardAbilities: le abilità di ogni carta, per la casella sotto l'illustrazione delle carte in campo (nome o «Effetto»).
 */
export type BattleNames = { cards: Map<string, string>; abilities: Map<string, string>; cardAbilities: Map<string, AbilityText[]> }

/** Nessun nome: le carte restano riconoscibili da rango e seme. */
export const NO_NAMES: BattleNames = { cards: new Map(), abilities: new Map(), cardAbilities: new Map() }

type Named = Record<string, { name?: string }>

/** Il nome di un'abilità nella lingua del sito, senza il segnaposto del valore («Scudo {x}%» → «Scudo»). */
const abilityLabel = (kind: 'keyword' | 'evolution', id: string) =>
  label(`game.${kind}.${id}.name`)?.replace(/\s*\{[^}]*\}%?/g, '').trim() || undefined

/** Carica nomi delle carte e delle abilità per la battaglia, nella lingua del sito (dati del set base, scaricati solo quando servono). */
export async function loadBattleNames(): Promise<BattleNames> {
  const [set, keywords, evolutions] = await Promise.all([
    import('../../../QUORMA-backend-engine/data/sets/BASE.json'),
    import('../../../QUORMA-backend-engine/data/keyword.json'),
    import('../../../QUORMA-backend-engine/data/evolutions.json'),
  ])
  const all = (set.default as unknown as { texts: Record<string, Record<string, string> | undefined> }).texts
  const texts = { ...all.it, ...all[getLang()] } // una carta non ancora tradotta resta in italiano
  const cards = new Map<string, string>()
  for (const [key, text] of Object.entries(texts)) {
    const m = /^card\.(.+)\.name$/.exec(key)
    if (m) cards.set(m[1], text)
  }
  const abilities = new Map<string, string>()
  for (const [kind, source] of [['keyword', keywords.default], ['evolution', evolutions.default]] as unknown as ['keyword' | 'evolution', Named][]) {
    for (const [id, value] of Object.entries(source)) {
      const name = abilityLabel(kind, id) ?? value?.name
      if (name) abilities.set(id, name)
    }
  }
  // un'abilità senza nome (scritta sulla carta) è un «Effetto», come nelle griglie (free)
  const cardAbilities = new Map<string, AbilityText[]>()
  for (const card of (set.default as unknown as { cards: { id: string; abilities?: { id?: string }[] }[] }).cards) {
    const list = (card.abilities ?? []).map((a, i): AbilityText => {
      const name = a.id ? abilities.get(a.id) : undefined
      return name ? { id: a.id!, name, text: '' } : { id: `${card.id}-${i}`, name: '', text: '', free: true }
    })
    if (list.length) cardAbilities.set(card.id, list)
  }
  return { cards, abilities, cardAbilities }
}
