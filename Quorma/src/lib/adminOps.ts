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

/** Una pagina di un elenco del backend; `page` parte da 0, `total` conta tutti gli elementi. */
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
/** Il ruolo di un account. */
export type Role = 'PLAYER' | 'ADMIN'
/** Un account nell'elenco dei giocatori, con il saldo in Schegge. */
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
/** Il dettaglio di un account: in più i conteggi di carte, mazzi, bustine, serie e scambi. */
export type UserDetail = UserSummary & {
  cards: number
  decks: number
  packsBought: number
  seriesPlayed: number
  tradesProposed: number
  tradesReceived: number
}
/** Il motivo di un movimento di Schegge. */
export type LedgerType = 'REGISTRATION_BONUS' | 'PACK_PURCHASE' | 'TRADE' | 'MATCH_REWARD' | 'MATCH_WIN_BONUS' | 'ADJUSTMENT'
/** Un movimento di Schegge, con il saldo dopo il movimento e, se c'è, l'oggetto che l'ha causato. */
export type LedgerEntry = { id: string; amount: number; balanceAfter: number; type: LedgerType; referenceType: string | null; referenceId: string | null; createdAt: string }

/** Elenco degli account, filtrato per testo, ruolo e stato. */
export const listUsers = (f: { q?: string; role?: Role | ''; disabled?: '' | 'true' | 'false'; page: number; size: number }) =>
  get<Page<UserSummary>>(`/admin/users${qs(f)}`)
/** Il dettaglio di un account. */
export const getUser = (id: string) => get<UserDetail>(`/admin/users/${e(id)}`)
/**
 * Disattiva o riattiva un account.
 * @param reason il motivo, che resta nel registro delle azioni
 */
export const setUserStatus = (id: string, disabled: boolean, reason: string) => adminRequest<UserDetail>('PUT', `/admin/users/${e(id)}/status`, { disabled, reason })
/**
 * Aggiunge (positivo) o toglie (negativo) Schegge a un account.
 * @param reason il motivo, che resta nel registro delle azioni
 */
export const adjustCredits = (id: string, amount: number, reason: string) => adminRequest<UserDetail>('POST', `/admin/users/${e(id)}/credits`, { amount, reason })
/** I movimenti di Schegge di un account, dal più recente. */
export const getLedger = (id: string, page: number, size: number) => get<Page<LedgerEntry>>(`/admin/users/${e(id)}/ledger${qs({ page, size })}`)

// ---------- News ----------
/** Il testo di una news in una lingua. */
export type NewsText = { title: string; summary?: string | null; body?: string | null }
/** Una news con i testi per lingua; `published` è vero quando la data di pubblicazione è passata. */
export type AdminNews = { id: string; publishedAt: string; published: boolean; createdAt: string; updatedAt: string; texts: Record<string, NewsText> }
/** Il corpo per creare o modificare una news; `publishedAt` nullo pubblica subito. */
export type NewsBody = { publishedAt: string | null; texts: Record<string, NewsText> }

/** Le news, dalla più recente. */
export const listNews = (page: number, size: number) => get<Page<AdminNews>>(`/admin/news${qs({ page, size })}`)
/** Una news. */
export const getNews = (id: string) => get<AdminNews>(`/admin/news/${e(id)}`)
/** Crea una news. */
export const createNews = (body: NewsBody) => adminRequest<AdminNews>('POST', '/admin/news', body)
/** Modifica una news. */
export const updateNews = (id: string, body: NewsBody) => adminRequest<AdminNews>('PUT', `/admin/news/${e(id)}`, body)
/** Elimina una news. */
export const deleteNews = (id: string) => adminRequest<null>('DELETE', `/admin/news/${e(id)}`)

// ---------- Messaggi di contatto ----------
/** Lo stato di un messaggio di contatto: nuovo o già gestito. */
export type ContactStatus = 'NEW' | 'HANDLED'
/** L'argomento scelto da chi scrive dal modulo Contatti. */
export type ContactTopic = 'ACCOUNT' | 'PAYMENTS' | 'PROBLEM' | 'OTHER'
/** Un messaggio arrivato dal modulo Contatti. */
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
/** I messaggi di contatto, filtrati per stato (vuoto: tutti). */
export const listContact = (status: ContactStatus | '', page: number, size: number) => get<Page<ContactMessage>>(`/admin/contact${qs({ status, page, size })}`)
/** Segna un messaggio come nuovo o gestito. */
export const setContactStatus = (id: string, status: ContactStatus) => adminRequest<ContactMessage>('PUT', `/admin/contact/${e(id)}/status`, { status })
/** Elimina un messaggio di contatto. */
export const deleteContact = (id: string) => adminRequest<null>('DELETE', `/admin/contact/${e(id)}`)

// ---------- Statistiche ----------
/** I numeri della piattaforma ad oggi: giocatori, attività, serie, scambi, bustine e carte. */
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
/** Un periodo: date ISO, estremi compresi. */
export type Range = { from: string; to: string }
/** Un giorno del grafico della crescita. */
export type GrowthDay = { day: string; registrations: number; totalPlayers: number; seriesFinished: number }
/** La crescita giorno per giorno nel periodo scelto. */
export type Growth = Range & { days: GrowthDay[] }
/** Un giorno dell'economia: bustine comprate, Schegge date e spese. */
export type EconomyDay = { day: string; packsBought: number; creditsIssued: number; creditsSpent: number }
/** L'economia delle Schegge nel periodo: totali, flussi per motivo, bustine per tipo e andamento giornaliero. */
export type Economy = Range & {
  creditsInCirculation: number
  creditsIssued: number
  creditsSpent: number
  flows: { type: LedgerType; issued: number; spent: number; movements: number }[]
  packs: { packType: string; packs: number; creditsSpent: number }[]
  days: EconomyDay[]
}
/** Un giorno delle ricompense: premi delle serie, bonus e quanti giocatori tornano a giocare. */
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
/** Le ricompense nel periodo (`zone` è il fuso orario dei giorni) e quanti iscritti tornano dopo la prima settimana. */
export type Rewards = Range & { zone: string; days: RewardDay[]; returnAfterFirstWeek: { day: string; signups: number; returned: number; windowClosed: number }[] }

/** I numeri della piattaforma ad oggi. */
export const getPlatform = () => get<PlatformStats>('/admin/stats/platform')
/** La crescita nel periodo (di base quello scelto dal backend). */
export const getGrowth = (r?: Partial<Range>) => get<Growth>(`/admin/stats/growth${qs({ ...r })}`)
/** L'economia delle Schegge nel periodo. */
export const getEconomy = (r?: Partial<Range>) => get<Economy>(`/admin/stats/economy${qs({ ...r })}`)
/** Le ricompense e il ritorno dei giocatori nel periodo. */
export const getRewards = (r?: Partial<Range>) => get<Rewards>(`/admin/stats/rewards${qs({ ...r })}`)

// ---------- Scambi e partite (supporto) ----------
/** Lo stato di uno scambio. */
export type TradeStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED'
/** Uno scambio tra due giocatori, con quante carte offre e chiede chi lo propone. */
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
/** Uno scambio con le singole carte, il lato (offerta o richiesta) e il proprietario. */
export type TradeDetail = { trade: TradeSummary; items: { cardInstanceId: string; side: string; cardCode: string; ownerId: string; ownerUsername: string }[] }
/** Gli scambi, filtrati per stato e giocatore. */
export const listTrades = (f: { status?: TradeStatus | ''; username?: string; page: number; size: number }) => get<Page<TradeSummary>>(`/admin/trades${qs(f)}`)
/** Il dettaglio di uno scambio. */
export const getTrade = (id: string) => get<TradeDetail>(`/admin/trades/${e(id)}`)

/** Il tipo di serie: sfida o stanza, partita libera, classificata. */
export type SeriesKind = 'CHALLENGE' | 'MATCHMAKING' | 'RANKED'
/** Una serie nell'elenco del supporto; `outcome` è visto dal giocatore A. */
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
/** Le serie, filtrate per stato, tipo e giocatore. */
export const listMatches = (f: { status?: string; kind?: SeriesKind | ''; username?: string; page: number; size: number }) => get<Page<SeriesSummary>>(`/admin/matches${qs(f)}`)

// ---------- Catalogo: pubblicazioni ----------
/** Una pubblicazione del catalogo per una fazione, con la versione nata e chi l'ha fatta. */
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
/** Lo storico delle pubblicazioni di una fazione. */
export const listPublications = (faction: string, page: number, size: number) => get<Page<Publication>>(`/admin/catalogue/publications${qs({ faction, page, size })}`)

// ---------- Registro delle azioni ----------
/** Il tipo di un'azione degli amministratori sugli account. */
export type AuditAction = 'CREDIT_ADJUSTMENT' | 'ACCOUNT_DISABLED' | 'ACCOUNT_ENABLED' | 'ADMIN_CREATED' | 'ADMIN_PASSWORD_RESET'
/** Un'azione di un amministratore su un account, con il motivo. */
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
/** Il registro delle azioni degli amministratori, per tutti o per un account. */
export const listAudit = (userId: string | undefined, page: number, size: number) => get<Page<AuditEntry>>(`/admin/audit${qs({ userId, page, size })}`)
