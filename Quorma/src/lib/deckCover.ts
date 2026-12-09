import { useEffect, useSyncExternalStore } from 'react'
import type { DeckDetail, GameCard, OwnedCard } from '../types/deck'
import { getSession } from './auth'
import { creatureTier } from './cards'
import { getDeck } from './decks'

// Copertina di un mazzo: una carta del mazzo, mostrata intera sulla scatola (DeckCover).
// Senza scelta del giocatore è la carta più forte del mazzo (autoCover): nessuno deve fare niente.
// Chi vuole ne sceglie un'altra dal pannello del mazzo (DeckCoverPicker).
// Il backend non ha un campo per la copertina: la scelta resta in questo browser, per giocatore.

// ---------- carte dei mazzi ----------
// La lista dei mazzi (GET /decks) non ha le carte: si legge ogni mazzo una volta (GET /decks/{id}) e si tiene qui.
const cards = new Map<string, OwnedCard[]>()
const loading = new Set<string>()
const failed = new Set<string>()
let version = 0
const listeners = new Set<() => void>()
const changed = () => {
  version++
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Dopo un salvataggio o una copia: le carte nuove del mazzo, senza rileggerlo. */
export function rememberDeckCards(deck: DeckDetail) {
  cards.set(deck.id, deck.cardList)
  failed.delete(deck.id)
  changed()
}

function load(id: string) {
  if (cards.has(id) || loading.has(id) || failed.has(id)) return
  loading.add(id)
  getDeck(id)
    .then((d) => cards.set(id, d.cardList))
    .catch(() => failed.add(id)) // resta l'illustrazione della fazione
    .finally(() => {
      loading.delete(id)
      changed()
    })
}

// ---------- scelta del giocatore ----------
const key = () => `quorma.copertine.${getSession()?.username ?? 'ospite'}`

function choices(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(key()) ?? '{}')
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

/** La carta scelta come copertina (cardId), o null per tornare a quella automatica. */
export function setDeckCover(deckId: string, cardId: string | null) {
  const all = choices()
  if (cardId) all[deckId] = cardId
  else delete all[deckId]
  try {
    localStorage.setItem(key(), JSON.stringify(all))
  } catch {
    /* archiviazione vietata: la scelta vale finché resta aperta la pagina */
  }
  changed()
}

/** La carta scelta come copertina di un mazzo su questo dispositivo, o `null` se non è stata scelta. */
export const chosenCover = (deckId: string): string | null => choices()[deckId] ?? null

// ---------- quale carta ----------
const power = (c: GameCard) => (c.atk ?? 0) + (c.def ?? 0)

/** Le carte diverse del mazzo, nell'ordine in cui proporle: creature dal Tier più alto, poi magie ed equipaggiamenti. */
export function coverCandidates(list: OwnedCard[]): OwnedCard[] {
  const seen = new Set<string>()
  const unique = list.filter((c) => !seen.has(c.cardId) && seen.add(c.cardId))
  const kind = { CREATURE: 0, SPELL: 1, EQUIPMENT: 2 }
  return unique.sort(
    (a, b) =>
      kind[a.kind] - kind[b.kind] ||
      (a.kind === 'CREATURE' ? creatureTier(b.rank) - creatureTier(a.rank) || power(b) - power(a) : 0) ||
      a.code.localeCompare(b.code),
  )
}

/** La copertina automatica: la creatura più forte (Tier più alto, poi ATK + DEF). */
export const autoCover = (list: OwnedCard[]): OwnedCard | null => coverCandidates(list)[0] ?? null

/** La carta da mostrare sulla scatola del mazzo: quella scelta se è ancora nel mazzo, altrimenti l'automatica.
 *  undefined finché le carte non arrivano; null se non si sono potute leggere (si mostra l'illustrazione della fazione). */
export function useDeckCover(deckId: string | null): GameCard | null | undefined {
  useSyncExternalStore(subscribe, () => version, () => 0)
  useEffect(() => {
    if (deckId) load(deckId)
  }, [deckId])
  if (!deckId || failed.has(deckId)) return null
  const list = cards.get(deckId)
  if (!list) return undefined
  const chosen = chosenCover(deckId)
  return (chosen && list.find((c) => c.cardId === chosen)) || autoCover(list)
}

/** Le carte del mazzo per la scelta della copertina (null finché non arrivano). */
export function useDeckCards(deckId: string | null): OwnedCard[] | null {
  useSyncExternalStore(subscribe, () => version, () => 0)
  useEffect(() => {
    if (deckId) load(deckId)
  }, [deckId])
  return deckId ? cards.get(deckId) ?? null : null
}
