// Cambio di password ed email (PUT /me/password, PUT /me/email). Entrambi chiedono la password attuale:
// se è sbagliata il backend risponde 403 auth.current_password_wrong, che NON fa uscire dall'account.
import { authedRequest, replaceSession, type AuthResponse } from './auth'
import { setProfileEmail } from './profile'

/**
 * Cambia la password. Il backend rifiuta da subito ogni token di prima, anche quello di questa sessione:
 * la risposta ha un token nuovo che va salvato subito, altrimenti alla chiamata dopo si esce. Gli altri
 * dispositivi devono accedere di nuovo.
 */
export async function changePassword(currentPassword: string, newPassword: string) {
  const r = await authedRequest<AuthResponse>('PUT', '/me/password', { currentPassword, newPassword })
  replaceSession(r)
}

/** Cambia l'email (il backend non la verifica). 409 auth.email_taken se è di un altro account. */
export async function changeEmail(email: string, currentPassword: string) {
  const r = await authedRequest<{ email: string }>('PUT', '/me/email', { email: email.trim(), currentPassword })
  setProfileEmail(r.email)
}
