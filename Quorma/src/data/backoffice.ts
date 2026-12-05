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
  { path: 'amministratori', label: 'Amministratori' },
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

