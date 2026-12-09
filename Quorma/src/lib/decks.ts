// Mazzi dal backend: GET /decks, GET /decks/{id}, POST /decks, PUT /decks/{id}, DELETE /decks/{id},
// POST /decks/{id}/defense, GET /decks/play-status. Qui le risposte diventano i tipi del frontend (types/deck.ts).
import type { Deck, DeckDetail, DeckStats, FactionId, OwnedCard, PlayStatus } from '../types/deck'
import { ApiError, translate, type FieldError } from './api'
import { authedRequest } from './auth'
import { DECK_SIZE, SUITS, SUIT_NAMES, getCollection, rankLabel, toBackendFaction, toFaction, toOwnedCard, type CardResponse } from './cards'
import { tx } from './i18n'

export { DECK_SIZE }

/**
 * Lunghezza massima del nome del mazzo (come nel design). La decide il frontend: il backend accetta fino a 64,
 * quindi il limite vale per ciò che si scrive (maxLength dei campi) e per ciò che si invia (fitDeckName in saveDeck).
 * I nomi più lunghi già salvati, o creati dal server come i mazzi iniziali, si accorciano al primo salvataggio;
 * finché restano lunghi vengono tagliati con i puntini dove si mostrano (decks.css, editor.css).
 */
export const DECK_NAME_MAX = 24

/** Il nome come lo vuole il gioco: senza spazi ai bordi ed entro DECK_NAME_MAX caratteri. */
export const fitDeckName = (name: string) => name.trim().slice(0, DECK_NAME_MAX).trimEnd()

// ---------- Forma delle risposte del backend ----------
type DeckSummary = {
  id: string
  name: string
  faction: string
  snapshotId: string
  defense: boolean
  outdated: boolean
  cardCount: number
  updatedAt: string
}

type DeckResponse = Omit<DeckSummary, 'cardCount'> & { cards: CardResponse[] }

type PlayStatusResponse = {
  canPlay: boolean
  outdatedDefense: string[]
  missingDefense: string[]
  outdatedDecks: { id: string; name: string; faction: string; defense: boolean }[]
  /** carte cedute in uno scambio */
  incompleteDecks?: { id: string; name: string; faction: string; defense: boolean; cardCount: number }[]
}

// ---------- Conversioni ----------
function toDeck(d: DeckSummary): Deck {
  return {
    id: d.id,
    name: d.name,
    faction: toFaction(d.faction),
    cards: d.cardCount,
    maxCards: DECK_SIZE,
    defense: d.defense,
    outdated: d.outdated,
  }
}

function toDetail(d: DeckResponse): DeckDetail {
  const faction = toFaction(d.faction)
  return {
    id: d.id,
    name: d.name,
    faction,
    cards: d.cards.length,
    maxCards: DECK_SIZE,
    defense: d.defense,
    outdated: d.outdated,
    snapshotId: d.snapshotId,
    cardList: d.cards.map((c) => toOwnedCard(c, faction)),
  }
}

/** Conteggi di un elenco di carte: creature, magie/equipaggiamenti e creature per seme. */
export function statsOf(cards: Pick<OwnedCard, 'kind' | 'suit'>[]): DeckStats {
  const creatures = cards.filter((c) => c.kind === 'CREATURE')
  return {
    creatures: creatures.length,
    spells: cards.length - creatures.length,
    magic: cards.filter((c) => c.kind === 'SPELL').length,
    equipment: cards.filter((c) => c.kind === 'EQUIPMENT').length,
    suits: SUITS.map((s) => ({ name: SUIT_NAMES[s], value: creatures.filter((c) => c.suit === s).length })),
  }
}

// ---------- Errori di un mazzo non valido (400 deck.invalid con l'elenco delle regole violate) ----------
function errorText(e: FieldError): string {
  const params = { ...e.params }
  // "C:VINCOLO/3" → "3 di Vincolo"
  if (e.code === 'deck.duplicate_slot' && typeof params.slot === 'string') {
    const m = /^C:(\w+)\/(\d+)$/.exec(params.slot)
    if (m) params.slot = tx('{0} di {1}', rankLabel(Number(m[2])), SUIT_NAMES[m[1] as keyof typeof SUIT_NAMES] ?? m[1])
  }
  return translate(e.code, params)
}

/** Le frasi da mostrare per un errore di salvataggio: una per regola violata, oppure il messaggio generale. */
export function deckErrorMessages(err: unknown): string[] {
  if (!(err instanceof ApiError)) return [translate(null)]
  if (err.errors.length) return [...new Set(err.errors.map(errorText))]
  return [err.message]
}

// ---------- Chiamate ----------
/** I mazzi del giocatore (GET /decks). */
export const listDecks = async () => (await authedRequest<DeckSummary[]>('GET', '/decks')).map(toDeck)

/** Un mazzo con tutte le sue carte (GET /decks/{id}). */
export const getDeck = async (id: string) => toDetail(await authedRequest<DeckResponse>('GET', `/decks/${id}`))

/** Le cifre di un mazzo (creature, magie, equipaggiamenti, carte per seme), calcolate dalle sue carte. */
export const getDeckStats = async (id: string) => statsOf((await getDeck(id)).cardList)

/** Elimina un mazzo. */
export const deleteDeck = (id: string) => authedRequest<null>('DELETE', `/decks/${id}`)

/** Sceglie il mazzo come difesa della sua fazione: lo usa chi sfida questo giocatore quando non è in linea. */
export const setDefenseDeck = async (id: string) => toDetail(await authedRequest<DeckResponse>('POST', `/decks/${id}/defense`))

type SaveInput = {
  /** assente = mazzo nuovo */
  id?: string
  name: string
  faction: FactionId
  /** pool candidati, il primo è quello più probabile (vedi Collection in cards.ts) */
  snapshotIds: string[]
  instanceIds: string[]
}

const isSnapshotError = (err: unknown) => err instanceof ApiError && err.errors.some((e) => e.code === 'deck.snapshot_invalid')

/**
 * Crea (POST) o aggiorna (PUT) un mazzo. Il backend vuole l'id del pool di carte della fazione: se rifiuta il
 * primo candidato perché è di un'altra fazione (deck.snapshot_invalid), riprova con il successivo.
 */
export async function saveDeck({ id, name, faction, snapshotIds, instanceIds }: SaveInput): Promise<DeckDetail> {
  let lastError: unknown = new ApiError(400, 'deck.snapshot_invalid', translate('deck.snapshot_invalid'))
  for (const snapshotId of snapshotIds) {
    try {
      const body = { name: fitDeckName(name), snapshotId, cardInstanceIds: instanceIds }
      const r = id
        ? await authedRequest<DeckResponse>('PUT', `/decks/${id}`, body)
        : await authedRequest<DeckResponse>('POST', '/decks', { ...body, faction: toBackendFaction(faction) })
      return toDetail(r)
    } catch (err) {
      lastError = err
      if (!isSnapshotError(err)) break
    }
  }
  throw lastError
}

/** Il primo nome libero per la copia: "Nome (copia)", "Nome (copia 2)"… sempre entro la lunghezza massima. */
function copyName(name: string, taken: string[]) {
  const used = new Set(taken.map((n) => n.toLowerCase()))
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? tx(' (copia)') : tx(' (copia {0})', n)
    const candidate = fitDeckName(name.trim().slice(0, DECK_NAME_MAX - suffix.length) + suffix)
    if (!used.has(candidate.toLowerCase())) return candidate
  }
}

/** Duplica un mazzo (GET /decks/{id} + POST /decks), sul pool di carte attuale della sua fazione. */
export async function duplicateDeck(id: string, takenNames: string[]): Promise<DeckDetail> {
  const [deck, collection] = await Promise.all([getDeck(id), getCollection()])
  const snapshotIds = [collection.snapshotFor[deck.faction], ...collection.snapshotIds, deck.snapshotId].filter(
    (s, i, all): s is string => !!s && all.indexOf(s) === i,
  )
  return saveDeck({ name: copyName(deck.name, takenNames), faction: deck.faction, snapshotIds, instanceIds: deck.cardList.map((c) => c.instanceId) })
}

// Un mazzo di difesa incompleto rende canPlay falso, ma il backend non lo elenca per fazione: lo ricaviamo dai mazzi.
function incomplete(list: NonNullable<PlayStatusResponse['incompleteDecks']>) {
  const incompleteDecks = list.map((d) => ({ ...d, faction: toFaction(d.faction) }))
  const incompleteDefense = [...new Set(incompleteDecks.filter((d) => d.defense).map((d) => d.faction))]
  return { incompleteDecks, incompleteDefense }
}

/** Se il giocatore può giocare, e quali mazzi di difesa o di gioco mancano o vanno aggiornati (GET /decks/play-status). */
export async function getPlayStatus(): Promise<PlayStatus> {
  const s = await authedRequest<PlayStatusResponse>('GET', '/decks/play-status')
  return {
    canPlay: s.canPlay,
    missingDefense: s.missingDefense.map(toFaction),
    outdatedDefense: s.outdatedDefense.map(toFaction),
    outdatedDecks: s.outdatedDecks.map((d) => ({ ...d, faction: toFaction(d.faction) })),
    ...incomplete(s.incompleteDecks ?? []),
  }
}
