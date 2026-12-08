// Voci del menu e nomi usati nel backoffice. Una sezione nuova: una voce qui e la sua pagina in BackofficeApp.tsx.
import type { ItemType, SetStatus } from '../lib/admin'
import type { LedgerType, Role } from '../lib/adminOps'
import { translate } from '../lib/api'
import { txAll } from '../lib/i18n'
import type { CardKind } from '../types/deck'

// path = primo pezzo dell'indirizzo dopo /backoffice; related = altri indirizzi della stessa sezione
export type Section = { path: string; label: string; related?: string[] }

// Il menu a gruppi: la gestione del gioco, il catalogo, gli account del backoffice.
export const MENU: { label: string; sections: Section[] }[] = [
  {
    label: 'Gioco',
    sections: [
      { path: '', label: 'Panoramica' },
      { path: 'statistiche', label: 'Statistiche' },
      { path: 'giocatori', label: 'Giocatori' },
      { path: 'supporto', label: 'Scambi e partite' },
      { path: 'messaggi', label: 'Messaggi' },
      { path: 'news', label: 'News' },
    ],
  },
  {
    label: 'Catalogo',
    sections: [
      { path: 'carte', label: 'Carte', related: ['nuova-carta'] },
      { path: 'set', label: 'Set', related: ['nuovo-set'] },
      { path: 'pacchetti', label: 'Pacchetti', related: ['nuovo-pacchetto'] },
      { path: 'bozza', label: 'Bozza' },
      { path: 'pubblicazioni', label: 'Pubblicazioni' },
      { path: 'importa', label: 'Importa ed esporta' },
      { path: 'simulazione', label: 'Simulazione' },
    ],
  },
  {
    label: 'Sistema',
    sections: [
      { path: 'amministratori', label: 'Amministratori' },
      { path: 'registro', label: 'Registro' },
    ],
  },
]
export const SECTIONS: Section[] = MENU.flatMap((g) => g.sections)

export const KIND_NAMES: Record<CardKind, string> = txAll({ CREATURE: 'Creatura', SPELL: 'Magia', EQUIPMENT: 'Equipaggiamento' })
export const KINDS: CardKind[] = ['CREATURE', 'SPELL', 'EQUIPMENT']
export const STATUS_NAMES: Record<SetStatus, string> = txAll({ BOZZA: 'Non in vendita', IN_VENDITA: 'In vendita', CHIUSA: 'Chiuso' })
export const STATUSES: SetStatus[] = ['BOZZA', 'IN_VENDITA', 'CHIUSA']
export const ITEM_NAMES: Record<ItemType, string> = txAll({ CARD: 'Carte', SET: 'Set', TEXT: 'Testi', PACK_TYPE: 'Pacchetti' })

// Gestione del gioco: movimenti delle Schegge, ruoli, azioni registrate
export const LEDGER_NAMES: Record<LedgerType, string> = txAll({
  REGISTRATION_BONUS: 'Bonus di registrazione',
  PACK_PURCHASE: 'Acquisto di un pacchetto',
  TRADE: 'Scambio',
  MATCH_REWARD: 'Premio di una serie',
  MATCH_WIN_BONUS: 'Bonus vittoria',
  ADJUSTMENT: 'Correzione di un admin',
})
export const ROLE_NAMES: Record<Role, string> = txAll({ PLAYER: 'Giocatore', ADMIN: 'Amministratore' })
export const ACTION_NAMES: Record<string, string> = txAll({
  CREDIT_ADJUSTMENT: 'Schegge corrette',
  ACCOUNT_DISABLED: 'Account disattivato',
  ACCOUNT_ENABLED: 'Account riattivato',
  ADMIN_CREATED: 'Amministratore creato',
  ADMIN_PASSWORD_RESET: 'Password reimpostata',
})

const known = ['it', 'en']
/** Le lingue da mostrare: italiano (obbligatorio) e inglese sempre, poi le altre che hanno un testo. */
export const localesFor = (present: string[]) => [...known, ...present.filter((l) => !known.includes(l)).sort()]

export const factionName = (code: string) => translate(`game.faction.${code.toLowerCase()}`)
export const subfactionName = (code: string) => translate(`game.subfaction.${code.toLowerCase()}`)

