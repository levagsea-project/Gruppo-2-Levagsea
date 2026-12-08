// Backoffice, la parte di gestione del gioco (fuori dal catalogo): giocatori, news, messaggi di contatto, statistiche,
// scambi e partite per il supporto, storico delle pubblicazioni e registro delle azioni degli admin.
//   GET  /admin/users?q&role&disabled&page&size     elenco degli account
//   GET  /admin/users/{id}                          dettaglio con i conteggi
//   PUT  /admin/users/{id}/status {disabled,reason} disattiva o riattiva
//   POST /admin/users/{id}/credits {amount,reason}  aggiunge o toglie Schegge
//   GET  /admin/users/{id}/ledger?page&size          movimenti delle Schegge
//   GET/POST /admin/news, GET/PUT/DELETE /admin/news/{id}
//   GET  /admin/contact?status, PUT /admin/contact/{id}/status {status}, DELETE /admin/contact/{id}
//   GET  /admin/stats/platform | growth | economy | rewards (?from&to, date ISO)
//   GET  /admin/trades?status&username, GET /admin/trades/{id}
//   GET  /admin/matches?status&kind&username
//   GET  /admin/catalogue/publications?faction
//   GET  /admin/audit?userId
// Tutte le date arrivano in ISO (UTC); gli elenchi sono pagine { items, page, size, total } con page che parte da 0.
import { adminRequest } from './adminAuth'

export type Page<T> = { items: T[]; page: number; size: number; total: number }

const e = encodeURIComponent
/** La query string senza i valori vuoti. */
function qs(params: Record<string, string | number | boolean | null | undefined>) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, String(v))
  const s = q.toString()
  return s ? `?${s}` : ''
}
const get = <T>(path: string) => adminRequest<T>('GET', path)

// ---------- Giocatori ----------
export type Role = 'PLAYER' | 'ADMIN'
export type UserSummary = {
  id: string
  username: string
  displayName: string
  email: string
  role: Role
  credits: number
  createdAt: string
  lastLoginAt: string | null
  disabledAt: string | null
}
export type UserDetail = UserSummary & {
  cards: number
  decks: number
  packsBought: number
  seriesPlayed: number
  tradesProposed: number
  tradesReceived: number
}
export type LedgerType = 'REGISTRATION_BONUS' | 'PACK_PURCHASE' | 'TRADE' | 'MATCH_REWARD' | 'MATCH_WIN_BONUS' | 'ADJUSTMENT'
export type LedgerEntry = { id: string; amount: number; balanceAfter: number; type: LedgerType; referenceType: string | null; referenceId: string | null; createdAt: string }

export const listUsers = (f: { q?: string; role?: Role | ''; disabled?: '' | 'true' | 'false'; page: number; size: number }) =>
  get<Page<UserSummary>>(`/admin/users${qs(f)}`)
export const getUser = (id: string) => get<UserDetail>(`/admin/users/${e(id)}`)
export const setUserStatus = (id: string, disabled: boolean, reason: string) => adminRequest<UserDetail>('PUT', `/admin/users/${e(id)}/status`, { disabled, reason })
export const adjustCredits = (id: string, amount: number, reason: string) => adminRequest<UserDetail>('POST', `/admin/users/${e(id)}/credits`, { amount, reason })
export const getLedger = (id: string, page: number, size: number) => get<Page<LedgerEntry>>(`/admin/users/${e(id)}/ledger${qs({ page, size })}`)

// ---------- News ----------
export type NewsText = { title: string; summary?: string | null; body?: string | null }
export type AdminNews = { id: string; publishedAt: string; published: boolean; createdAt: string; updatedAt: string; texts: Record<string, NewsText> }
export type NewsBody = { publishedAt: string | null; texts: Record<string, NewsText> }

export const listNews = (page: number, size: number) => get<Page<AdminNews>>(`/admin/news${qs({ page, size })}`)
export const getNews = (id: string) => get<AdminNews>(`/admin/news/${e(id)}`)
export const createNews = (body: NewsBody) => adminRequest<AdminNews>('POST', '/admin/news', body)
export const updateNews = (id: string, body: NewsBody) => adminRequest<AdminNews>('PUT', `/admin/news/${e(id)}`, body)
export const deleteNews = (id: string) => adminRequest<null>('DELETE', `/admin/news/${e(id)}`)

// ---------- Messaggi di contatto ----------
export type ContactStatus = 'NEW' | 'HANDLED'
export type ContactTopic = 'ACCOUNT' | 'PAYMENTS' | 'PROBLEM' | 'OTHER'
export type ContactMessage = {
  id: string
  topic: ContactTopic
  email: string
  subject: string | null
  message: string
  status: ContactStatus
  createdAt: string
  handledBy: string | null
  handledAt: string | null
}
export const listContact = (status: ContactStatus | '', page: number, size: number) => get<Page<ContactMessage>>(`/admin/contact${qs({ status, page, size })}`)
export const setContactStatus = (id: string, status: ContactStatus) => adminRequest<ContactMessage>('PUT', `/admin/contact/${e(id)}/status`, { status })
export const deleteContact = (id: string) => adminRequest<null>('DELETE', `/admin/contact/${e(id)}`)

// ---------- Statistiche ----------
export type PlatformStats = {
  players: number
  disabledPlayers: number
  newPlayers7d: number
  newPlayers30d: number
  activePlayers7d: number
  activePlayers30d: number
  seriesFinished: number
  seriesFinished7d: number
  gamesPlayed: number
  tradesAccepted: number
  tradesPending: number
  packsBought: number
  cardsOwned: number
}
export type Range = { from: string; to: string } // date ISO, estremi compresi
export type GrowthDay = { day: string; registrations: number; totalPlayers: number; seriesFinished: number }
export type Growth = Range & { days: GrowthDay[] }
export type EconomyDay = { day: string; packsBought: number; creditsIssued: number; creditsSpent: number }
export type Economy = Range & {
  creditsInCirculation: number
  creditsIssued: number
  creditsSpent: number
  flows: { type: LedgerType; issued: number; spent: number; movements: number }[]
  packs: { packType: string; packs: number; creditsSpent: number }[]
  days: EconomyDay[]
}
export type RewardDay = {
  day: string
  seriesRewards: number
  winBonuses: number
  registrationBonuses: number
  packsSpent: number
  playersFirstSeries: number
  playersSecondSeries: number
  medianSecondsToSecondSeries: number | null
}
export type Rewards = Range & { zone: string; days: RewardDay[]; returnAfterFirstWeek: { day: string; signups: number; returned: number; windowClosed: number }[] }

export const getPlatform = () => get<PlatformStats>('/admin/stats/platform')
export const getGrowth = (r?: Partial<Range>) => get<Growth>(`/admin/stats/growth${qs({ ...r })}`)
export const getEconomy = (r?: Partial<Range>) => get<Economy>(`/admin/stats/economy${qs({ ...r })}`)
export const getRewards = (r?: Partial<Range>) => get<Rewards>(`/admin/stats/rewards${qs({ ...r })}`)

// ---------- Scambi e partite (supporto) ----------
export type TradeStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED'
export type TradeSummary = {
  id: string
  status: TradeStatus
  proposerId: string
  proposerUsername: string
  recipientId: string
  recipientUsername: string
  offered: number
  requested: number
  createdAt: string
  resolvedAt: string | null
}
export type TradeDetail = { trade: TradeSummary; items: { cardInstanceId: string; side: string; cardCode: string; ownerId: string; ownerUsername: string }[] }
export const listTrades = (f: { status?: TradeStatus | ''; username?: string; page: number; size: number }) => get<Page<TradeSummary>>(`/admin/trades${qs(f)}`)
export const getTrade = (id: string) => get<TradeDetail>(`/admin/trades/${e(id)}`)

export type SeriesKind = 'CHALLENGE' | 'MATCHMAKING' | 'RANKED'
export type SeriesSummary = {
  id: string
  kind: SeriesKind
  status: 'IN_PROGRESS' | 'FINISHED'
  outcome: 'A_WIN' | 'B_WIN' | 'DRAW' | null
  playerAId: string
  playerAUsername: string
  playerBId: string
  playerBUsername: string
  games: number
  createdAt: string
  finishedAt: string | null
}
export const listMatches = (f: { status?: string; kind?: SeriesKind | ''; username?: string; page: number; size: number }) => get<Page<SeriesSummary>>(`/admin/matches${qs(f)}`)

// ---------- Catalogo: pubblicazioni ----------
export type Publication = {
  id: string
  publishedAt: string
  faction: string
  snapshotId: string
  versionLabel: string
  basedOnId: string | null
  source: string
  reactivated: boolean
  draftId: string | null
  publishedBy: string | null
  publishedByUsername: string | null
  note: string | null
}
export const listPublications = (faction: string, page: number, size: number) => get<Page<Publication>>(`/admin/catalogue/publications${qs({ faction, page, size })}`)

// ---------- Registro delle azioni ----------
export type AuditAction = 'CREDIT_ADJUSTMENT' | 'ACCOUNT_DISABLED' | 'ACCOUNT_ENABLED' | 'ADMIN_CREATED' | 'ADMIN_PASSWORD_RESET'
export type AuditEntry = {
  id: string
  action: AuditAction
  adminId: string
  adminUsername: string
  targetUserId: string
  targetUsername: string
  amount: number | null
  reason: string
  createdAt: string
}
export const listAudit = (userId: string | undefined, page: number, size: number) => get<Page<AuditEntry>>(`/admin/audit${qs({ userId, page, size })}`)
