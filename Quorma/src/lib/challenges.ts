// Sfide per nome (/challenges) e stanze (/rooms). Accettare una sfida o entrare in una stanza gioca subito la serie.
import { ApiError } from './api'
import { authedRequest, getSession } from './auth'
import { toBackendFaction } from './cards'
import type { DeckPick, SeriesResponse } from './series'
import type { FactionId } from '../types/deck'
import { tx } from './i18n'

type UserRef = { id: string; username: string }

/** Una sfida a un giocatore per nome: dura 48 ore; `seriesId` c'è quando è stata accettata e giocata. */
export type Challenge = {
  id: string
  code: string
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED'
  challenger: UserRef
  opponent: UserRef
  challengerFaction: string
  createdAt: string
  expiresAt: string
  resolvedAt?: string | null
  seriesId?: string | null
}

/** Una stanza aperta: chiunque la veda può entrare e giocare subito la serie. Scade dopo 10 minuti. */
export type Room = {
  id: string
  code: string
  creator: UserRef
  creatorFaction: string
  status: 'OPEN' | 'MATCHED' | 'EXPIRED' | 'CANCELLED'
  createdAt: string
  expiresAt: string
  seriesId?: string
}

const decksBody = (decks: DeckPick) =>
  (Object.keys(decks) as FactionId[]).map((f) => ({ faction: toBackendFaction(f), deckId: decks[f] }))

/** Le sfide ricevute e inviate. */
export const listChallenges = () => authedRequest<Challenge[]>('GET', '/challenges')
/**
 * Sfida un giocatore per nome, anche se non è in linea.
 * @param startingFaction la fazione della prima partita
 * @param decks un mazzo per fazione
 */
export const createChallenge = (opponentUsername: string, startingFaction: FactionId, decks: DeckPick) =>
  authedRequest<Challenge>('POST', '/challenges', { opponentUsername, startingFaction: toBackendFaction(startingFaction), decks: decksBody(decks) })
/** Accetta una sfida: la serie si gioca subito e arriva nella risposta. */
export const acceptChallenge = (id: string, decks: DeckPick) =>
  authedRequest<SeriesResponse>('POST', `/challenges/${id}/accept`, { decks: decksBody(decks) })
/** Rifiuta una sfida ricevuta. */
export const declineChallenge = (id: string) => authedRequest<Challenge>('POST', `/challenges/${id}/decline`)
/** Ritira una sfida inviata. */
export const cancelChallenge = (id: string) => authedRequest<Challenge>('POST', `/challenges/${id}/cancel`)

/** Le stanze aperte da altri giocatori. */
export const listRooms = () => authedRequest<Room[]>('GET', '/rooms')
/**
 * Apre una stanza e ricorda che questo account ne ha una, per rileggerla poi con GET /rooms/mine.
 * @param startingFaction la fazione della prima partita
 * @param decks un mazzo per fazione
 */
export async function openRoom(startingFaction: FactionId, decks: DeckPick) {
  try {
    const room = await authedRequest<Room>('POST', '/rooms', { startingFaction: toBackendFaction(startingFaction), decks: decksBody(decks) })
    setOpenedRoom(true)
    return room
  } catch (err) {
    // Aperta da un altro dispositivo, oppure risposta persa dopo che il server l'ha creata.
    if (err instanceof ApiError && (err.code === 'room.already_open' || err.status === 0 || err.status >= 500)) setOpenedRoom(true)
    throw err
  }
}
/** Entra in una stanza: la serie si gioca subito e arriva nella risposta. */
export const joinRoom = (code: string, decks: DeckPick) =>
  authedRequest<SeriesResponse>('POST', `/rooms/${code}/join`, { decks: decksBody(decks) })
/** Chiude la propria stanza prima che qualcuno entri. */
export const cancelRoom = (code: string) => authedRequest<Room>('POST', `/rooms/${code}/cancel`)

// Chi non ha mai aperto una stanza riceve 404 da /rooms/mine, e il browser scrive in console ogni 404 anche se gestito.
// Perciò lo chiediamo solo se questo account ha aperto una stanza da questo browser. Una stanza aperta da un altro
// dispositivo qui compare solo provando ad aprirne una (room.already_open).
const openedRoomKey = (user: string) => `quorma.stanza.${user}`
const openedRoomMemory = new Set<string>() // se l'archiviazione è bloccata vale finché la pagina resta aperta

function hasOpenedRoom(user: string) {
  try {
    return openedRoomMemory.has(user) || localStorage.getItem(openedRoomKey(user)) !== null
  } catch {
    return false
  }
}

function setOpenedRoom(opened: boolean) {
  const user = getSession()?.username
  if (!user) return
  if (opened) openedRoomMemory.add(user)
  else openedRoomMemory.delete(user)
  try {
    if (opened) localStorage.setItem(openedRoomKey(user), '1')
    else localStorage.removeItem(openedRoomKey(user))
  } catch {
    // archiviazione bloccata: resta il ricordo in memoria
  }
}

/** L'ultima stanza che ho aperto; null se non ne ho mai aperta una. */
export async function getMyRoom(): Promise<Room | null> {
  const user = getSession()?.username
  if (user && !hasOpenedRoom(user)) return null
  try {
    return await authedRequest<Room>('GET', '/rooms/mine')
  } catch (err) {
    if (!(err instanceof ApiError) || err.status !== 404) throw err
    if (err.code === 'room.not_found') setOpenedRoom(false) // es. database ricreato
    return null
  }
}

/** "47 h" · "12 min" · "meno di un minuto" */
export function timeLeft(iso: string, now = Date.now()) {
  const minutes = Math.floor((Date.parse(iso) - now) / 60_000)
  if (minutes < 1) return tx('meno di un minuto')
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h` : tx('{0} min', minutes)
}
