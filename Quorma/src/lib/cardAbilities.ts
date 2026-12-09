// Abilità delle carte come le manda il backend (CardAbility, in /collection, /decks, /packs/open, scambi,
// /friends/{username}/collection e GET /cards), trasformate nel testo che mostrano le carte.
//   kind keyword / evolution: titolo, frase e versione breve sono etichette (nameKey, textKey, shortKey) di
//     data/labels/<lingua>.json; i segnaposto {nome} si riempiono con values, già formattati dal backend.
//   kind written: text è la frase già composta nella lingua textLocale; shortText la versione per il fronte della
//     carta (null se è troppo lunga: si mostra shortKey, «Effetto speciale»). text null = effetto non descrivibile.
//   related: le parole chiave ed Evoluzioni che l'abilità concede o toglie, con la stessa forma, per il pop-up.
// Il backoffice ha le carte nel formato del motore: il backend le descrive nella stessa forma (lib/admin.ts, describeAbilities).
import { label } from './api'
import { tx } from './i18n'

/**
 * Il testo di un'abilità come lo mostra il sito: id, nome e frase.
 *
 * free = effetto scritto sulla carta, senza un nome ufficiale; short = versione breve per il fronte della carta;
 * related = le parole chiave che questa abilità concede o toglie, spiegate nel pop-up
 */
export type AbilityText = { id: string; name: string; text: string; free?: boolean; short?: string; related?: AbilityText[] }

/** Un'abilità come la descrive il backend (quorma.backend.text.CardAbility). */
export type CardAbility = {
  id: string | null
  kind: 'keyword' | 'evolution' | 'written'
  nameKey: string
  textKey: string | null
  shortKey: string | null
  variant: string | null
  values: Record<string, string> | null
  text: string | null
  shortText: string | null
  textLocale: string | null
  related?: CardAbility[]
}

/** L'etichetta con i segnaposto riempiti; undefined se l'etichetta manca o resta un segnaposto senza valore. */
function fill(key: string | null, values: Record<string, string> | null): string | undefined {
  const text = key ? label(key) : undefined
  if (!text) return undefined
  const filled = text.replace(/\{(\w+)\}/g, (all, name: string) => values?.[name] ?? all)
  return /\{\w+\}/.test(filled) ? undefined : filled // meglio nessun testo che una frase con i segnaposto
}

function toAbilityText(a: CardAbility, index: number): AbilityText | null {
  const related = (a.related ?? []).map(toAbilityText).filter((r): r is AbilityText => r !== null)
  if (a.kind === 'written') {
    if (!a.text) return null
    return { id: `effetto-${index}`, name: fill(a.nameKey, null) ?? tx('Effetto'), text: a.text, free: true, short: a.shortText ?? undefined, related }
  }
  const name = fill(a.nameKey, a.values)
  const text = fill(a.textKey, a.values)
  if (!a.id || !name || !text) return null
  return { id: a.id, name, text, short: fill(a.shortKey, a.values), related }
}

/** Le abilità di una carta con nome e descrizione; quelle che non si sanno descrivere vengono saltate. */
export function cardAbilityTexts(abilities: unknown): AbilityText[] {
  if (!Array.isArray(abilities)) return []
  return (abilities as CardAbility[]).map(toAbilityText).filter((a): a is AbilityText => a !== null)
}

/** Una voce del fronte della carta: l'abilità, la parola da premere e il testo breve. */
export type FrontPart = { ability: AbilityText; label: string; detail: string }

/** Le voci del fronte della carta: `label` è la parola premibile (vuota se la frase è già intera), `detail` il testo breve. */
export const frontParts = (abilities: AbilityText[]): FrontPart[] =>
  abilities.map((ability) => {
    if (ability.free) return ability.short ? { ability, label: '', detail: ability.short } : { ability, label: label('game.ability.written.short') ?? tx('Effetto speciale'), detail: '' }
    return { ability, label: ability.name, detail: ability.short ?? '' }
  })

/** Il testo breve per il fronte della carta, quando la carta non è premibile. */
export const abilityFront = (abilities: AbilityText[]) =>
  frontParts(abilities).map((p) => [p.label, p.detail].filter(Boolean).join(': ')).join(' · ')
