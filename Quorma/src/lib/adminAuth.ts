// Accesso al backoffice, separato da quello del gioco: nello stesso browser si può essere admin e giocatore insieme.
// Il backend ha un solo POST /auth/login: qui si accettano solo gli account ADMIN. I permessi veri li controlla il server.
// La sessione finisce chiudendo la scheda (sessionStorage): per il backoffice non c'è "Ricordami".
import { ApiError, request } from './api'
import type { AuthResponse, LoginData } from './auth'
import { tx } from './i18n'

/** L'indirizzo della pagina di accesso al backoffice. */
export const ADMIN_LOGIN = '/backoffice/accedi'

const KEY = 'quorma.admin.session'
type AdminSession = { token: string; username: string; expiresAt: number }

let memory: AdminSession | null = null // se l'archiviazione è bloccata l'accesso vale finché la pagina resta aperta

/** Accede e salva la sessione. Un account giocatore viene rifiutato, e il suo token non si conserva. */
export async function loginAdmin({ username, password }: LoginData) {
  const r = await request<AuthResponse>('POST', '/auth/login', { body: { username: username.trim(), password } })
  if (r.role !== 'ADMIN') throw new ApiError(403, null, tx('Questo account non ha i permessi di amministratore.'))
  memory = { token: r.token, username: r.username, expiresAt: Date.now() + r.expiresInSeconds * 1000 }
  try {
    sessionStorage.setItem(KEY, JSON.stringify(memory))
  } catch {
    // resta in memoria
  }
}

/** La sessione del backoffice, o `null` se non c'è o è scaduta (in quel caso la cancella). */
export function getAdminSession(): AdminSession | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (raw) memory = JSON.parse(raw) as AdminSession
  } catch {
    // archiviazione bloccata o dato rovinato: vale quella in memoria, se c'è
  }
  if (memory && memory.expiresAt <= Date.now()) clearAdminSession()
  return memory
}

/** Esce dal backoffice: dimentica la sessione, in memoria e nel sessionStorage. */
export function clearAdminSession() {
  memory = null
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // niente da cancellare
  }
}

function expired(): ApiError {
  clearAdminSession()
  window.location.replace(`${ADMIN_LOGIN}?scaduta`)
  return new ApiError(401, null, tx('Sessione scaduta: accedi di nuovo.'))
}

/** Chiamata con il token dell'amministratore; se non vale più si torna all'accesso del backoffice. */
export async function adminRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  const session = getAdminSession()
  if (!session) throw expired()
  try {
    return await request<T>(method, path, { body, token: session.token })
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) throw expired()
    throw err
  }
}

/** Cambia la propria password (PUT /me/password). Il backend invalida i token di prima e ne manda uno nuovo, che si
 *  salva al posto del vecchio: la sessione continua. */
export async function changeAdminPassword(currentPassword: string, newPassword: string) {
  const r = await adminRequest<AuthResponse>('PUT', '/me/password', { currentPassword, newPassword })
  memory = { token: r.token, username: r.username, expiresAt: Date.now() + r.expiresInSeconds * 1000 }
  try {
    sessionStorage.setItem(KEY, JSON.stringify(memory))
  } catch {
    // resta in memoria
  }
}
