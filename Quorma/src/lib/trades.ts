// Amici e scambi (design: Pagina-Scambi e Pagina-Scambi-Proposta).
//
// Endpoint del backend: /friends, /friends/requests, /users/search, /blocks, /trades. Si scambia solo tra amici e
// mai le carte dei mazzi di difesa: un account nuovo, che ha solo i due mazzi iniziali, non ha ancora niente da scambiare.
import { ApiError, GENERIC } from './api'
import { authedRequest } from './auth'
import { toOwnedCard, type CardResponse } from './cards'
import type { OwnedCard } from '../types/deck'
import { tx, txAll, locale } from './i18n'

// ---------- Forma dei dati ----------
export type Player = { username: string; displayName: string; avatar: string | null }
export type Friend = Player & { since: string }
export type FriendRequest = Player & { id: string; createdAt: string }
export type FriendRequests = { received: FriendRequest[]; sent: FriendRequest[] }
export type Relation = 'NONE' | 'FRIEND' | 'REQUEST_SENT' | 'REQUEST_RECEIVED'
export type SearchResult = Player & { relation: Relation } // GET /users/search

export type TradeStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED'
export type Trade = {
  id: string
  status: TradeStatus
  myRole: 'PROPOSER' | 'RECIPIENT'
  proposer: Player
  recipient: Player
  offer: OwnedCard[] // carte del proponente
  request: OwnedCard[] // carte del destinatario
  createdAt: string
  resolvedAt: string | null
}

/** Regole del documento: almeno una carta, al massimo 10 per parte. */
export const TRADE_MAX_PER_SIDE = 10

// ---------- Dal punto di vista di chi guarda ----------
export const otherPlayer = (t: Trade) => (t.myRole === 'PROPOSER' ? t.recipient : t.proposer)
export const cardsIGive = (t: Trade) => (t.myRole === 'PROPOSER' ? t.offer : t.request)
export const cardsIGet = (t: Trade) => (t.myRole === 'PROPOSER' ? t.request : t.offer)

/** Le tre schede della pagina: proposte da rispondere, proposte mie in attesa, concluse. */
export type TradeTab = 'arrivo' | 'inviate' | 'concluse'
export const tabOf = (t: Trade): TradeTab => (t.status !== 'PENDING' ? 'concluse' : t.myRole === 'RECIPIENT' ? 'arrivo' : 'inviate')

// ---------- Errori ----------
// Il backend non ha ancora le frasi di questi codici in data/labels/it.json: finché mancano le teniamo qui.
// Se un giorno le aggiunge, vince la sua frase (ApiError.message).
const MESSAGES: Record<string, string> = txAll({
  'user.not_found': 'Nessun giocatore con questo nome.',
  'friend.not_found': 'Questo giocatore non è tra i tuoi amici.',
  'friend.self': 'Non puoi aggiungere te stesso.',
  'friend.already_friends': 'Siete già amici.',
  'friend.request_pending': 'C’è già una richiesta in attesa con questo giocatore.',
  'friend.blocked': 'Non puoi inviare una richiesta a questo giocatore.',
  'friend.limit': 'Hai raggiunto il limite di amici o di richieste in attesa.',
  'friend.request_not_found': 'Questa richiesta non esiste più.',
  'friend.request_not_pending': 'Questa richiesta è già stata gestita.',
  'trade.not_friends': 'Puoi scambiare carte solo con i tuoi amici.',
  'trade.empty': 'Scegli almeno una carta.',
  'trade.too_many_cards': `Al massimo ${TRADE_MAX_PER_SIDE} carte per parte.`,
  'trade.card_not_owned': 'Una delle carte scelte non appartiene più a chi la offre.',
  'trade.card_in_defense_deck': 'Le carte del mazzo di difesa non si possono scambiare.',
  'trade.limit': 'Hai già troppe proposte in attesa: aspetta una risposta o annullane una.',
  'trade.not_found': 'Questo scambio non esiste più.',
  'trade.not_pending': 'Questo scambio è già concluso.',
  'trade.card_unavailable': 'Una carta non è più disponibile: lo scambio è stato annullato.',
})

/** Frase per il giocatore da un errore di amici o scambi. */
export function tradeError(err: unknown): string {
  if (!(err instanceof ApiError)) return GENERIC
  if (err.code && MESSAGES[err.code] && err.message === GENERIC) return MESSAGES[err.code]
  return err.message
}


// ---------- Risposte del backend ----------
type TradeCardResponse = CardResponse & { instanceId?: string }
type TradeResponse = Omit<Trade, 'offer' | 'request'> & { offer: TradeCardResponse[]; request: TradeCardResponse[] }
type Paged<T> = T[] | { content: T[] }

// Nel documento le carte dello scambio hanno "instanceId" più i campi di CollectionCardResponse (che lo chiama
// cardInstanceId): accettiamo entrambi.
const toCard = (c: TradeCardResponse) => toOwnedCard({ ...c, cardInstanceId: c.cardInstanceId ?? c.instanceId ?? '' })
const toTrade = (t: TradeResponse): Trade => ({ ...t, offer: t.offer.map(toCard), request: t.request.map(toCard) })
const items = <T,>(p: Paged<T>) => (Array.isArray(p) ? p : p.content)
const user = (username: string) => encodeURIComponent(username)

// ---------- Amici ----------
export const listFriends = () => authedRequest<Friend[]>('GET', '/friends')
export const listFriendRequests = () => authedRequest<FriendRequests>('GET', '/friends/requests')
/** 201 con la richiesta; se l'altro mi aveva già invitato diventa subito amicizia (200, {friend}). */
export const sendFriendRequest = (username: string) =>
  authedRequest<FriendRequest | { friend: Friend }>('POST', '/friends/requests', { username: username.trim() })
export const acceptFriendRequest = (id: string) => authedRequest<Friend>('POST', `/friends/requests/${id}/accept`)
export const declineFriendRequest = (id: string) => authedRequest<null>('POST', `/friends/requests/${id}/decline`)
export const cancelFriendRequest = (id: string) => authedRequest<null>('POST', `/friends/requests/${id}/cancel`)
/** Toglie l'amicizia: le proposte in attesa tra i due vengono annullate. */
export const removeFriend = (username: string) => authedRequest<null>('DELETE', `/friends/${user(username)}`)
/** Giocatori per nome (almeno 3 caratteri, al massimo 20 risultati), con il rapporto che hai con ciascuno. */
export const searchUsers = (q: string) => authedRequest<SearchResult[]>('GET', `/users/search?q=${encodeURIComponent(q.trim())}`)
export const listBlocks = () => authedRequest<Player[]>('GET', '/blocks')
/** Blocca un giocatore: toglie l'amicizia e chiude le richieste e le proposte in attesa tra i due. */
export const blockUser = (username: string) => authedRequest<null>('PUT', `/blocks/${user(username)}`)
export const unblockUser = (username: string) => authedRequest<null>('DELETE', `/blocks/${user(username)}`)

/** Le carte scambiabili di un amico (stessa forma di GET /collection). */
export async function getFriendCollection(username: string): Promise<OwnedCard[]> {
  const r = await authedRequest<{ cards: CardResponse[] }>('GET', `/friends/${user(username)}/collection`)
  return r.cards.map((c) => toOwnedCard(c))
}

// ---------- Scambi ----------
/** I miei scambi, più recenti prima (il backend li pagina: chiediamo una pagina larga). */
export const listTrades = async () => items(await authedRequest<Paged<TradeResponse>>('GET', '/trades?page=0&size=100')).map(toTrade)

export const createTrade = async (recipientUsername: string, offer: string[], request: string[]) =>
  toTrade(await authedRequest<TradeResponse>('POST', '/trades', { recipientUsername, offer, request }))

export const acceptTrade = async (id: string) => toTrade(await authedRequest<TradeResponse>('POST', `/trades/${id}/accept`))
export const declineTrade = async (id: string) => toTrade(await authedRequest<TradeResponse>('POST', `/trades/${id}/decline`))
export const cancelTrade = async (id: string) => toTrade(await authedRequest<TradeResponse>('POST', `/trades/${id}/cancel`))

// ---------- Sorgente dei dati ----------
// La pagina parla con questo insieme di funzioni (prima c'erano anche i dati di prova, quando il backend non aveva gli scambi).
export const backendTrades = {
  listFriends, listFriendRequests, sendFriendRequest, acceptFriendRequest, declineFriendRequest, cancelFriendRequest, removeFriend,
  searchUsers, listBlocks, blockUser, unblockUser,
  getFriendCollection, listTrades, createTrade, acceptTrade, declineTrade, cancelTrade,
}
export type TradesApi = typeof backendTrades

// ---------- Testi ----------
/** Iniziali per l'ogiva: due lettere dal nome visualizzato. */
export const initials = (p: Player) =>
  (p.displayName || p.username)
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')

const time = (d: Date) => d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })

/** "Oggi, 18:12", "Ieri, 21:05" oppure "12 nov". */
export function when(iso: string) {
  const d = new Date(iso)
  const today = new Date()
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000)
  if (days === 0) return tx('Oggi, {0}', time(d))
  if (days === 1) return tx('Ieri, {0}', time(d))
  return d.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
}

export const cardsLabel = (n: number) => (n === 1 ? tx('1 carta') : tx('{0} carte', n))
