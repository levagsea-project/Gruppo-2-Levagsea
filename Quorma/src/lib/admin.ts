// Backoffice: chiamate a /admin/catalogue e /v1/simulate (solo amministratori) e conversioni dei dati.
//
// Due modi di cambiare il catalogo, come nel backend:
//   subito     testi, stato e date dei set, carte dentro un set, tipi di pacchetto che esistono già
//   con bozza  carte nuove o modificate, set nuovi, tipi di pacchetto nuovi: si controllano e si pubblicano insieme
import { cardAbilityTexts, type AbilityText, type CardAbility } from './cardAbilities'
import { ApiError, GENERIC } from './api'
import { adminRequest } from './adminAuth'
import { toFaction } from './cards'
import { getLang } from './i18n'
import type { CardKind, GameCard, SuitId } from '../types/deck'

// ---------- Tipi del backend ----------
/** La fazione come la scrive il backend. */
export type BackendFaction = 'RESISTENZA_UMANA' | 'POTENZE_ARTIFICIALI'
/** Lo stato di un set: in bozza (non visibile), in vendita o chiuso. */
export type SetStatus = 'BOZZA' | 'IN_VENDITA' | 'CHIUSA'
/** Il tipo di una voce della bozza del catalogo. */
export type ItemType = 'CARD' | 'SET' | 'TEXT' | 'PACK_TYPE'
/** A che cosa appartiene un testo tradotto: carta, set o tipo di pacchetto. */
export type TextKind = 'CARD' | 'SET' | 'PACK_TYPE'
/** Import di un file di set: `add-only` aggiunge solo ciò che manca, `upsert` aggiorna anche ciò che esiste. */
export type ImportMode = 'add-only' | 'upsert'
/** I quattro Tier delle carte, dal più comune al più raro. */
export const TIERS = ['TIER_1', 'TIER_2', 'TIER_3', 'TIER_4'] as const
/** Il codice di un Tier (`TIER_1`…`TIER_4`). */
export type TierCode = (typeof TIERS)[number]

/** Una carta come la scrive un file di set: i campi del motore più i set. */
export type EngineCard = {
  id: string
  kind: CardKind
  rank?: number
  suit?: SuitId
  subfaction?: string
  faction?: BackendFaction
  atk?: number
  def?: number
  abilities: unknown[]
  sets?: string[]
}
/** Stato e date di un set, nel formato che il backend accetta (date ISO, `null` se non c'è). */
export type SetBody = { status: SetStatus; release_date: string | null; close_date: string | null }
/**
 * on_sale: false toglie dalla vendita solo questo tipo (il set e gli altri tipi restano); se manca, un tipo nuovo è in vendita
 * e uno esistente tiene il suo valore
 */
export type PackBody = { set: string; price: number; slots: Record<TierCode, number>; support_slots: number; featured: boolean; on_sale?: boolean }
/** Il catalogo pubblicato (GET /admin/catalogue/export): le carte e i testi per lingua (`chiave → frase`). */
export type CatalogueExport = { cards: EngineCard[]; texts: Record<string, Record<string, string>> }
/** Un set com'è nel database, con il numero di carte e i nomi per lingua. */
export type SetView = { code: string; status: SetStatus; releaseDate: string | null; closeDate: string | null; cards: number; names: Record<string, string> }
/** Un tipo di pacchetto com'è nel database: set, prezzo, carte per Tier e se è in vendita. */
export type PackView = { code: string; set: string; price: number; slots: Record<TierCode, number>; supportSlots: number; featured: boolean; onSale: boolean; names?: Record<string, string> }
/** La bozza del catalogo: le modifiche che si controllano e si pubblicano insieme. */
export type Draft = { id: string; status: string; source: string; note: string | null; createdAt: string }
/**
 * Una voce della bozza: `key` è il codice (della carta, del set…), `payload` il contenuto come lo scrive il backend.
 */
export type DraftItem = { type: ItemType; key: string; payload: Record<string, unknown> }
/** La bozza aperta con tutte le sue voci. */
export type DraftDetail = { draft: Draft; items: DraftItem[] }
/** Un problema trovato controllando la bozza o un import; `message` è già una frase per l'amministratore. */
export type Problem = { code: string; faction: string | null; subject: string | null; message: string }
/** Che cosa cambierebbe la pubblicazione per una fazione: carte aggiunte, cambiate e invariate. */
export type FactionPreview = { faction: string; touched: boolean; added: number; changed: number; unchanged: number; total: number; reactivates: boolean }
/** Il controllo di una bozza o di un import: `ok` è falso se ci sono problemi che bloccano la pubblicazione. */
export type DraftReport = {
  ok: boolean
  problems: Problem[]
  warnings: Problem[]
  factions: FactionPreview[]
  cardsToCreate: number
  textsToWrite: number
  setsToCreate: number
  linksToAdd: number
  packTypesToCreate: number
}
/**
 * Il risultato di una pubblicazione: per ogni fazione se nasce una nuova versione, e quante cose sono state scritte.
 */
export type PublishResult = {
  factions: { faction: string; outcome: 'NEW_SNAPSHOT' | 'REACTIVATED' | 'UNCHANGED' }[]
  cardsCreated: number
  textsWritten: number
  setsCreated: number
  linksAdded: number
  packTypesCreated: number
}
/** La risposta di un import: il controllo e, se non era una prova (`dryRun`), il risultato della pubblicazione. */
export type ImportResponse = { dryRun: boolean; report: DraftReport; result: PublishResult | null; cards: number; texts: number; sets: number }
/** Le differenze tra un file di set e il catalogo pubblicato (POST /admin/catalogue/drift). */
export type DriftReport = {
  inSync: boolean
  missingCards: string[]
  changedCards: string[]
  extraCards: string[]
  missingLinks: string[]
  missingTexts: string[]
  differingTexts: string[]
}
/** Il log di una partita simulata (POST /v1/simulate): esito e, se chiesti, i totali per giocatore. */
export type SimulationLog = {
  result: { outcome: 'A_WIN' | 'B_WIN' | 'DRAW'; reason: string; turns_played: number; life: Record<'A' | 'B', number> }
  totals?: { players: Record<'A' | 'B', { damage_dealt: number; spill_damage: number; kills: number; creatures_lost: number }> }
}

// ---------- Chiamate ----------
const BASE = '/admin/catalogue'
const e = encodeURIComponent
const call = <T = null>(method: string, path: string, body?: unknown) => adminRequest<T>(method, BASE + path, body)

/** Il catalogo pubblicato: carte e testi (GET /admin/catalogue/export). */
export const getExport = () => call<CatalogueExport>('GET', '/export')

/** La bozza aperta con il suo contenuto, o null: il backend risponde 404 quando non ce n'è una. */
async function getOpenDraft(): Promise<DraftDetail | null> {
  try {
    const draft = await call<Draft>('GET', '/draft')
    return await call<DraftDetail>('GET', `/drafts/${draft.id}`)
  } catch (err) {
    if (err instanceof ApiError && err.code === 'catalogue.draft_not_found') return null
    throw err
  }
}
/**
 * Apre una bozza nuova.
 * @param note nota facoltativa, vuota diventa `null`
 */
export const openDraft = (note: string) => call<Draft>('POST', '/drafts', { note: note.trim() || null })
/** Scarta la bozza e tutte le sue voci. */
export const discardDraft = (id: string) => call('DELETE', `/drafts/${id}`)
/** Riallinea la bozza al catalogo pubblicato nel frattempo da un altro amministratore. */
export const rebaseDraft = (id: string) => call('POST', `/drafts/${id}/rebase`)
/** Controlla la bozza senza pubblicarla. */
export const previewDraft = (id: string) => call<DraftReport>('GET', `/drafts/${id}/preview`)
/**
 * Pubblica la bozza.
 * @param note nota della pubblicazione, vuota diventa `null`
 */
export const publishDraft = (id: string, note: string) => call<PublishResult>('POST', `/drafts/${id}/publish`, { note: note.trim() || null })
/** Aggiunge o sostituisce una carta nella bozza. */
export const draftCard = (id: string, card: EngineCard) => call('PUT', `/drafts/${id}/cards/${e(card.id)}`, card)
/** Aggiunge o sostituisce un set nella bozza. */
export const draftSet = (id: string, code: string, body: SetBody) => call('PUT', `/drafts/${id}/sets/${e(code)}`, body)
/** Aggiunge o sostituisce un tipo di pacchetto nella bozza. */
export const draftPack = (id: string, code: string, body: PackBody) => call('PUT', `/drafts/${id}/pack-types/${e(code)}`, body)
/**
 * Aggiunge o sostituisce un testo tradotto nella bozza.
 * @param locale la lingua (`it`, `en`…)
 * @param body i campi del testo: `name` e, per carte e set, `flavour` o `description`
 */
export const draftText = (id: string, kind: TextKind, code: string, locale: string, body: object) => call('PUT', `/drafts/${id}/texts/${kind}/${e(code)}/${e(locale)}`, body)
/** Toglie una voce dalla bozza. */
export const removeDraftItem = (id: string, type: ItemType, key: string) => call('DELETE', `/drafts/${id}/items/${type}/${e(key)}`)

/** Scrive subito un testo tradotto di una carta, di un set o di un tipo di pacchetto già pubblicato (senza bozza). */
export const putText = (kind: TextKind, code: string, locale: string, body: object) => call('PUT', `/texts/${kind}/${e(code)}/${e(locale)}`, body)
/** Cambia subito stato e date di un set esistente. */
export const updateSet = (code: string, body: SetBody) => call<SetView>('PUT', `/sets/${e(code)}`, body)
/** Mette una carta pubblicata in un set. */
export const addToSet = (set: string, card: string) => call('PUT', `/sets/${e(set)}/cards/${e(card)}`)
/** Toglie una carta da un set. */
export const removeFromSet = (set: string, card: string) => call('DELETE', `/sets/${e(set)}/cards/${e(card)}`)
/** Cambia subito un tipo di pacchetto esistente. */
export const putPack = (code: string, body: PackBody) => call<PackView>('PUT', `/pack-types/${e(code)}`, body)
/** Elimina un tipo di pacchetto. */
export const deletePack = (code: string) => call('DELETE', `/pack-types/${e(code)}`)

/**
 * Importa un file di set.
 * @param batch il contenuto del file, com'è
 * @param mode `add-only` o `upsert`
 * @param dryRun `true` per controllare soltanto, senza scrivere niente
 */
export const importBatch = (batch: unknown, mode: ImportMode, dryRun: boolean) => call<ImportResponse>('POST', `/import?mode=${mode}&dryRun=${dryRun}`, batch)
/** Confronta un file di set con il catalogo pubblicato, senza cambiare niente. */
export const compareBatch = (batch: unknown) => call<DriftReport>('POST', '/drift', batch)
/** Fa giocare una partita al motore con mazzi e regole dati, senza salvarla. */
export const simulate = (input: unknown) => adminRequest<SimulationLog>('POST', '/v1/simulate', input)

// ---------- Errori ----------
/**
 * Un errore del backoffice pronto da mostrare: frase, dettaglio tecnico, codice e, se c'è, il controllo che l'ha causato.
 */
export type AdminError = { message: string; reason: string | null; code: string | null; report: DraftReport | null }

/** L'errore in frasi: `reason` è il dettaglio in inglese che il backend dà agli sviluppatori. */
export function toAdminError(err: unknown): AdminError {
  if (!(err instanceof ApiError)) return { message: GENERIC, reason: err instanceof Error ? err.message : null, code: null, report: null }
  const { reason, report } = err.details
  return {
    message: err.message, // anche 401 e 403 hanno il loro codice (auth.unauthorized, auth.forbidden)
    reason: typeof reason === 'string' ? reason : null,
    code: err.code,
    report: report && typeof report === 'object' ? (report as DraftReport) : null,
  }
}

// ---------- Il catalogo come lo mostra il backoffice ----------
/** Tutto quello che serve al backoffice per il catalogo: pubblicato, set, tipi di pacchetto e bozza aperta. */
export type Catalogue = { exported: CatalogueExport; sets: SetView[]; packs: PackView[]; draft: DraftDetail | null }

/** Carica insieme catalogo pubblicato, set, tipi di pacchetto e bozza aperta. */
export async function loadCatalogue(): Promise<Catalogue> {
  const [exported, sets, packs, draft] = await Promise.all([
    getExport(),
    call<SetView[]>('GET', '/sets'),
    call<PackView[]>('GET', '/pack-types'),
    getOpenDraft(),
  ])
  return { exported, sets, packs, draft }
}

/** Un testo tradotto: il nome e `extra`, il testo di colore della carta o la descrizione del set (vuoto per i pacchetti). */
export type TextEntry = { name: string; extra: string }
/** Una riga dell'elenco delle carte nel backoffice: la carta, la sua versione pubblicata, i testi e i set. */
export type CardRow = {
  code: string
  /** quella in bozza, se c'è, altrimenti quella pubblicata */
  card: EngineCard
  published: EngineCard | null
  inDraft: boolean
  faction: BackendFaction
  texts: Record<string, TextEntry>
  sets: string[]
}

/** Le sottofazioni di ogni fazione. */
export const SUBFACTIONS: Record<BackendFaction, string[]> = {
  RESISTENZA_UMANA: ['ADATTATI', 'SPEZZASIGILLI', 'PORTANOME', 'SEGNATERRA'],
  POTENZE_ARTIFICIALI: ['SEKTAC', 'MEROZYN', 'EFFRIX', 'YLMOR'],
}
/** Le due fazioni, nell'ordine del backoffice. */
export const FACTIONS = Object.keys(SUBFACTIONS) as BackendFaction[]

/** La fazione di una carta: quella scritta, altrimenti quella della sua sottofazione. */
export const factionOf = (c: EngineCard): BackendFaction =>
  c.faction ?? (SUBFACTIONS.POTENZE_ARTIFICIALI.includes(c.subfaction ?? '') ? 'POTENZE_ARTIFICIALI' : 'RESISTENZA_UMANA')

/** Le voci della bozza di un tipo (vuoto se non c'è bozza). */
export const draftItems = (cat: Catalogue, type: ItemType) => cat.draft?.items.filter((i) => i.type === type) ?? []
/** La voce della bozza con questo tipo e codice, o `null`. */
export const draftItem = (cat: Catalogue, type: ItemType, key: string) => draftItems(cat, type).find((i) => i.key === key) ?? null

const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** I testi di una carta, di un set o di un tipo di pacchetto in ogni lingua (pack_type.<code>.name nell'export).
 *  Quelli pubblicati vincono: la bozza scrive solo ciò che manca. */
export function textsOf(cat: Catalogue, kind: TextKind, code: string): Record<string, TextEntry> {
  const extra = kind === 'CARD' ? 'flavour' : kind === 'SET' ? 'description' : ''
  const out: Record<string, TextEntry> = {}
  for (const { payload: p } of draftItems(cat, 'TEXT')) {
    if (p.kind === kind && p.code === code) out[str(p.locale)] = { name: str(p.name), extra: extra ? str(p[extra]) : '' }
  }
  for (const [locale, table] of Object.entries(cat.exported.texts)) {
    const prefix = `${kind.toLowerCase()}.${code}.`
    if (table[`${prefix}name`]) out[locale] = { name: table[`${prefix}name`], extra: extra ? (table[prefix + extra] ?? '') : '' }
  }
  return out
}

/** Le carte pubblicate e quelle in bozza, ordinate per codice: la versione in bozza prevale. */
export function cardRows(cat: Catalogue): CardRow[] {
  const published = new Map(cat.exported.cards.map((c) => [c.id, c]))
  const drafted = new Map(draftItems(cat, 'CARD').map((i) => [i.key, i.payload as unknown as EngineCard]))
  return [...new Set([...published.keys(), ...drafted.keys()])].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((code) => {
    const live = published.get(code) ?? null
    const card = drafted.get(code) ?? live!
    return {
      code,
      card,
      published: live,
      inDraft: drafted.has(code),
      faction: factionOf(card),
      texts: textsOf(cat, 'CARD', code),
      sets: live?.sets ?? card.sets ?? [],
    }
  })
}

/** Una riga dell'elenco dei set: `live` è il set nel database, `null` se esiste solo in bozza. */
export type SetRow = { code: string; live: SetView | null; status: SetStatus; releaseDate: string | null; closeDate: string | null; texts: Record<string, TextEntry> }

/** I set del database e quelli nuovi, ancora solo in bozza. */
export function setRows(cat: Catalogue): SetRow[] {
  const live: SetRow[] = cat.sets.map((s) => ({ code: s.code, live: s, status: s.status, releaseDate: s.releaseDate, closeDate: s.closeDate, texts: textsOf(cat, 'SET', s.code) }))
  const known = new Set(cat.sets.map((s) => s.code))
  const drafted: SetRow[] = draftItems(cat, 'SET')
    .filter((i) => !known.has(i.key))
    .map(({ key, payload: p }) => ({
      code: key,
      live: null,
      status: (str(p.status) || 'BOZZA') as SetStatus,
      releaseDate: str(p.release_date) || null,
      closeDate: str(p.close_date) || null,
      texts: textsOf(cat, 'SET', key),
    }))
  return [...live, ...drafted]
}

/** Una riga dell'elenco dei tipi di pacchetto: `live` è falso se esiste solo in bozza; `texts` è il nome per lingua, facoltativo. */
export type PackRow = { code: string; live: boolean; body: PackBody; texts: Record<string, TextEntry> }

/** I tipi di pacchetto del database e quelli nuovi, ancora solo in bozza. */
export function packRows(cat: Catalogue): PackRow[] {
  const known = new Set(cat.packs.map((p) => p.code))
  return [
    ...cat.packs.map((p) => ({
      code: p.code,
      live: true,
      body: { set: p.set, price: p.price, slots: p.slots, support_slots: p.supportSlots, featured: p.featured, on_sale: p.onSale ?? true },
      // names di GET /pack-types (lingua → nome), più quelli ancora in bozza
      texts: { ...textsOf(cat, 'PACK_TYPE', p.code), ...Object.fromEntries(Object.entries(p.names ?? {}).map(([l, name]) => [l, { name, extra: '' }])) },
    })),
    ...draftItems(cat, 'PACK_TYPE')
      .filter((i) => !known.has(i.key))
      .map(({ key, payload }) => {
        const p = payload as Partial<PackBody>
        return {
          code: key,
          live: false,
          texts: textsOf(cat, 'PACK_TYPE', key),
          body: {
            set: p.set ?? '',
            price: p.price ?? 0,
            slots: { TIER_1: 0, TIER_2: 0, TIER_3: 0, TIER_4: 0, ...p.slots },
            support_slots: p.support_slots ?? 0,
            featured: p.featured ?? false,
            on_sale: p.on_sale ?? true,
          },
        }
      }),
  ]
}

/** Il testo delle abilità come lo vede il giocatore, per carte nel formato del motore (anche in bozza): fino a 2000 alla
 *  volta, nello stesso ordine, nella lingua del sito. Non salva e non controlla niente. */
export async function describeAbilities(cards: { id: string; kind: string; abilities: unknown[] }[]): Promise<{ id: string; abilities: AbilityText[]; untexted: number }[]> {
  const r = await call<{ id: string; abilities: CardAbility[] }[]>('POST', '/abilities/describe', cards.map(({ id, kind, abilities }) => ({ id, kind, abilities })))
  return r.map((c) => {
    const abilities = cardAbilityTexts(c.abilities)
    return { id: c.id, abilities, untexted: (c.abilities?.length ?? 0) - abilities.length }
  })
}

/** Il nome nella lingua del sito, poi in italiano (che ogni testo ha), altrimenti il codice. */
export const nameOf = (texts: Record<string, TextEntry>, code: string) => (texts[getLang()] ?? texts.it)?.name || code

/** Per disegnare la carta come la vede il giocatore; abilities = il testo dato da describeAbilities. */
export function toGameCard(row: CardRow, card: EngineCard, abilities: AbilityText[] = []): GameCard {
  const own = row.texts[getLang()]
  const text = own ?? row.texts.it
  return {
    cardId: row.code,
    code: row.code,
    faction: toFaction(row.faction),
    kind: card.kind,
    name: text?.name || row.code,
    subfaction: card.subfaction ?? null,
    suit: card.suit ?? null,
    rank: card.rank ?? null,
    atk: card.atk ?? null,
    def: card.def ?? null,
    slot: row.code,
    flavour: text?.extra || null,
    textLocale: own ? getLang() : 'it',
    sets: [],
    abilities,
  }
}

/** La bozza aperta, o una nuova se non ce n'è. Se un altro amministratore l'ha appena aperta, si usa quella. */
export async function ensureDraft(): Promise<string> {
  const open = await getOpenDraft()
  if (open) return open.draft.id
  try {
    return (await openDraft('')).id
  } catch (err) {
    const other = err instanceof ApiError && err.code === 'catalogue.draft_open_exists' ? await getOpenDraft() : null
    if (!other) throw err
    return other.draft.id
  }
}

/** Scarica un oggetto come file JSON. */
export function downloadJson(name: string, value: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ---------- Amministratori ----------
/** Un account amministratore. */
export type AdminUser = { id: string; username: string; email: string; createdAt: string; lastLoginAt: string | null; disabledAt: string | null }

// "sistema" è l'account interno del backend che firma le pubblicazioni del catalogo: è ADMIN ma non accede e non si gestisce.
const SYSTEM_USER = 'sistema'

/** Gli account amministratore veri (le pagine dell'elenco utenti sono da 100; gli admin sono pochi). */
export async function listAdmins(): Promise<AdminUser[]> {
  const all: AdminUser[] = []
  for (let page = 0; ; page++) {
    const r = await adminRequest<{ items: AdminUser[]; total: number }>('GET', `/admin/users?role=ADMIN&size=100&page=${page}`)
    all.push(...r.items.filter((u) => u.username !== SYSTEM_USER))
    if (!r.items.length || (page + 1) * 100 >= r.total) return all.sort((a, b) => a.username.localeCompare(b.username))
  }
}

/**
 * Crea un account amministratore.
 * @param body dati del nuovo account e motivo, che resta nel registro delle azioni
 */
export const createAdmin = (body: { username: string; email: string; password: string; reason: string }) => adminRequest<AdminUser>('POST', '/admin/admins', body)

/** Nuova password per un altro amministratore (la propria si cambia con changeAdminPassword). */
export const resetAdminPassword = (id: string, password: string, reason: string) =>
  adminRequest<AdminUser>('PUT', `/admin/admins/${encodeURIComponent(id)}/password`, { password, reason })
