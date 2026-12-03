// Voci del menu e nomi usati nel backoffice. Una sezione nuova: una voce qui e la sua pagina in BackofficeApp.tsx.
import type { ItemType, SetStatus } from '../lib/admin'
import { translate } from '../lib/api'
import { txAll } from '../lib/i18n'
import type { CardKind } from '../types/deck'

// path = primo pezzo dell'indirizzo dopo /backoffice; related = altri indirizzi della stessa sezione
export type Section = { path: string; label: string; related?: string[] }

export const SECTIONS: Section[] = [
  { path: '', label: 'Panoramica' },
  { path: 'carte', label: 'Carte', related: ['nuova-carta'] },
  { path: 'set', label: 'Set', related: ['nuovo-set'] },
  { path: 'pacchetti', label: 'Pacchetti', related: ['nuovo-pacchetto'] },
  { path: 'bozza', label: 'Bozza' },
  { path: 'importa', label: 'Importa ed esporta' },
  { path: 'simulazione', label: 'Simulazione' },
]

export const KIND_NAMES: Record<CardKind, string> = txAll({ CREATURE: 'Creatura', SPELL: 'Magia', EQUIPMENT: 'Equipaggiamento' })
export const KINDS: CardKind[] = ['CREATURE', 'SPELL', 'EQUIPMENT']
export const STATUS_NAMES: Record<SetStatus, string> = txAll({ BOZZA: 'Non in vendita', IN_VENDITA: 'In vendita', CHIUSA: 'Chiuso' })
export const STATUSES: SetStatus[] = ['BOZZA', 'IN_VENDITA', 'CHIUSA']
export const ITEM_NAMES: Record<ItemType, string> = txAll({ CARD: 'Carte', SET: 'Set', TEXT: 'Testi', PACK_TYPE: 'Pacchetti' })

const known = ['it', 'en']
/** Le lingue da mostrare: italiano (obbligatorio) e inglese sempre, poi le altre che hanno un testo. */
export const localesFor = (present: string[]) => [...known, ...present.filter((l) => !known.includes(l)).sort()]

export const factionName = (code: string) => translate(`game.faction.${code.toLowerCase()}`)
export const subfactionName = (code: string) => translate(`game.subfaction.${code.toLowerCase()}`)

/** Cosa vogliono dire i codici del controllo della bozza. Il messaggio tecnico del backend resta sotto, in inglese. */
export const PROBLEMS: Record<string, string> = txAll({
  'draft.item_invalid': 'Un elemento della bozza non è scritto nel modo giusto.',
  'draft.card_invalid': 'I dati della carta non sono validi.',
  'draft.card_identity_changed': 'Fazione, tipo, sottofazione, seme e rango di una carta pubblicata non si possono cambiare.',
  'draft.card_no_italian_text': 'Alla carta nuova manca il testo italiano.',
  'draft.set_no_italian_text': 'Al set nuovo manca il nome italiano.',
  'draft.set_unknown': 'Il set indicato non esiste e non è nella bozza.',
  'draft.text_unknown_target': 'Il testo è di una carta o di un set che non esiste.',
  'draft.text_name_taken': 'Un’altra carta usa già questo nome nella stessa lingua.',
  'draft.card_in_no_set': 'La carta non è in nessun set: sarà nel gioco ma in nessun pacchetto.',
  'card.invalid': 'Il motore non accetta la carta.',
  'card.wrong_faction': 'La carta è della fazione sbagliata.',
  'card.duplicate_ability': 'La stessa abilità compare due volte.',
  'card.too_many_keywords': 'Troppe parole chiave sulla carta.',
  'card.too_many_evolutions': 'Troppe Evoluzioni sulla carta.',
  'card.rank_not_allowed': 'Un’abilità non è ammessa per il rango della carta.',
  'card.no_ability': 'La carta non ha nessuna abilità.',
  'card.bind_failed': 'Il motore non riesce a leggere un’abilità della carta.',
  'pool.empty': 'La fazione non ha carte.',
  'pool.duplicate_card_id': 'Due carte hanno lo stesso codice.',
  'pack.unknown_card': 'Un pacchetto contiene una carta che non esiste.',
  'pack.no_creature_for_tier': 'Mancano creature di un Tier per riempire un pacchetto.',
  'pack.no_support_card': 'Mancano magie o equipaggiamenti per riempire un pacchetto.',
})
