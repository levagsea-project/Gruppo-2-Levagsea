// Negozio e buste: acquisto e apertura sono due passi, e le buste chiuse stanno sul server.
//   GET  /packs                 i tipi in vendita
//   POST /packs/buy             compra una busta chiusa: scala i crediti, nessuna carta pescata
//   GET  /packs/unopened        le mie buste chiuse, dalla più vecchia (su ogni dispositivo)
//   POST /packs/{packId}/open   apre la busta: le carte si pescano ora ed entrano nella collezione. Ripeterla dà le
//                               stesse carte, quindi dopo un errore di rete si riprova senza rischi.
// Nel browser resta solo la copia in memoria della lista delle buste chiuse, per il segnale sulla voce Pacchetti.
import { ApiError, GENERIC, translate } from './api'
import { authedRequest, getSession, isDemoSession } from './auth'
import { getCollection, toBackendFaction, toFaction, toOwnedCard, type CardResponse } from './cards'
import type { FactionId, OwnedCard } from '../types/deck'

type SetRef = { code: string; name: string }

/** Un tipo di busta in vendita: prezzo, set, quante carte e di quali Tier. */
export type PackType = {
  code: string
  /** nella lingua del sito; null se il tipo non ha nome (allora l'etichetta pack.type.<code>) */
  name: string | null
  price: number
  size: number
  slots: Record<string, number>
  supportSlots: number
  featured: boolean
  set: SetRef
}

type PurchaseResponse = {
  packId: string
  packType: string
  name: string | null
  faction: string
  set: SetRef
  size: number
  price: number
  creditsAfter: number
  purchasedAt: string
}
type PackOpenResponse = { packId: string; packType: string; snapshotId: string; price: number; creditsAfter: number; cards: CardResponse[] }

/** Una busta comprata e ancora chiusa. */
export type UnopenedPack = { id: string; packType: string; name: string | null; faction: FactionId; set: SetRef; size: number; purchasedAt: string }

/** Una busta aperta: isNew[i] dice se la carta i era nuova per la collezione (null = non si è potuto sapere). */
export type OpenedPack = { id: string; packType: string; name: string | null; faction: FactionId; cards: OwnedCard[]; isNew: (boolean | null)[] }

/** Le buste in vendita (GET /packs). */
export const listPacks = () => authedRequest<PackType[]>('GET', '/packs')

/** Nome della busta: quello del backend; se il tipo non ne ha, l'etichetta pack.type.<code>, poi il codice. */
export function packName(code: string, name?: string | null) {
  if (name) return name
  const label = translate(`pack.type.${code}`)
  return label === GENERIC ? code : label
}

/**
 * Una chiave nuova per l'header `Idempotency-Key`: se la stessa richiesta d'acquisto parte due volte, il backend la conta una volta sola.
 */
export const newPurchaseKey = () =>
  crypto.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16))

/** Errore dopo il quale non si sa se l'acquisto è avvenuto: si riprova con la stessa chiave, senza pagare due volte. */
export const isUncertain = (err: unknown) => err instanceof ApiError && (err.status === 0 || err.status >= 500)

const toUnopened = (r: PurchaseResponse): UnopenedPack => ({
  id: r.packId,
  packType: r.packType,
  name: r.name,
  faction: toFaction(r.faction),
  set: r.set,
  size: r.size,
  purchasedAt: r.purchasedAt,
})

/** Compra una busta, che resta chiusa finché non si apre. La stessa chiave ripetuta dà la stessa busta. */
export async function buyPack(code: string, faction: FactionId, key: string) {
  const r = await authedRequest<PurchaseResponse>(
    'POST',
    '/packs/buy',
    { packType: code, faction: toBackendFaction(faction) },
    { 'Idempotency-Key': key },
  )
  const pack = toUnopened(r)
  keep((list) => (list.some((p) => p.id === pack.id) ? list : [...list, pack]))
  return { pack, creditsAfter: r.creditsAfter }
}

/** Apre le buste una dopo l'altra. Se una non si apre, restituisce quelle aperte fino lì e l'errore. */
export async function openPacks(ids: string[]): Promise<{ opened: OpenedPack[]; error: unknown }> {
  const all = unopened ?? (await refreshUnopened())
  // Le carte già possedute servono solo per dire "nuova" o "doppione": se non arrivano, l'apertura va avanti lo stesso.
  const owned = await getCollection().then((c) => new Set(c.cards.map((x) => x.cardId))).catch(() => null)
  const opened: OpenedPack[] = []
  try {
    for (const id of ids) {
      const r = await authedRequest<PackOpenResponse>('POST', `/packs/${encodeURIComponent(id)}/open`)
      const info = all.find((p) => p.id === id)
      const cards = r.cards.map((c) => toOwnedCard(c))
      const isNew = cards.map((c) => {
        if (!owned) return null
        const fresh = !owned.has(c.cardId)
        owned.add(c.cardId)
        return fresh
      })
      opened.push({ id: r.packId, packType: r.packType, name: info?.name ?? null, faction: info?.faction ?? cards[0]?.faction ?? 'umani', cards, isNew })
      keep((list) => list.filter((p) => p.id !== id))
    }
    return { opened, error: null }
  } catch (error) {
    // 404 pack.not_found: la busta non c'è più (aperta altrove): la lista va riletta
    if (error instanceof ApiError && error.code === 'pack.not_found') void refreshUnopened()
    return { opened, error }
  }
}

// ---------- Buste chiuse (copia in memoria di GET /packs/unopened) ----------
let unopened: UnopenedPack[] | null = null
let owner: string | undefined
const listeners = new Set<() => void>()

function keep(change: (list: UnopenedPack[]) => UnopenedPack[]) {
  unopened = change(unopened ?? [])
  owner = getSession()?.username
  listeners.forEach((notify) => notify())
}

/** Rilegge le buste chiuse dal server. Se non riesce resta l'ultima lista letta. */
export async function refreshUnopened(): Promise<UnopenedPack[]> {
  if (!getSession() || isDemoSession()) return []
  const list = (await authedRequest<PurchaseResponse[]>('GET', '/packs/unopened')).map(toUnopened)
  keep(() => list)
  return list
}

/** Le buste chiuse lette finora (vuoto se non ancora lette o se l'account è cambiato). */
// Sempre lo stesso elenco vuoto: useSyncExternalStore vuole un valore stabile, un [] nuovo a ogni lettura ridisegna all'infinito.
const NONE: UnopenedPack[] = []
/** Le buste comprate e non ancora aperte da questo account. */
export const unopenedPacks = (): UnopenedPack[] => (owner === getSession()?.username ? (unopened ?? NONE) : NONE)

/** Quante buste sono ancora da aprire. */
export const unopenedCount = () => unopenedPacks().length

/** Avvisa quando cambiano le buste chiuse (per il segnale sulla voce Pacchetti). */
export function subscribeUnopened(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Le buste salvate nel browser dal vecchio flusso (prima che stessero sul server): non servono più. */
export function forgetBrowserPacks() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('quorma.buste.')) localStorage.removeItem(k)
  } catch {
    /* niente da togliere */
  }
}
