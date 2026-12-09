// Nome e immagine del giocatore: GET /me/profile e PUT /me/profile {displayName, avatar}. Gli altri giocatori
// (amici, scambi) vedono questi. Restano in memoria e si leggono all'ingresso nell'app (useProfileSync in App.tsx).
//
// Immagine: frontend e backend leggono la stessa lista (data/avatars.ts). Se il backend rifiuta un codice
// (validation.avatar.unknown, per esempio un'immagine scelta nel browser prima che la lista fosse condivisa) l'immagine
// resta in questo browser e al backend va solo il nome; il prossimo ingresso riprova a mandarla.
// In modalità demo non c'è backend: nome e immagine stanno solo nel browser.
import { useEffect, useSyncExternalStore } from 'react'
import { ApiError, translate } from './api'
import { USERNAME_MAX, USERNAME_MIN, authedRequest, getSession, isDemoSession } from './auth'
import { avatars } from '../data/avatars'

type Profile = { username: string; displayName: string; avatar: string; email: string | null }

const listeners = new Set<() => void>()
let known: Profile | null = null
let version = 0 // cresce a ogni cambio: useSyncExternalStore ridisegna chi mostra nome e immagine

function changed() {
  version++
  listeners.forEach((notify) => notify())
}

// ---------- Nel browser: modalità demo, l'immagine che il backend non accetta ancora, i profili di prima ----------
type Local = { name?: string; avatar?: string }
const localKey = () => `quorma.profile.${getSession()?.username ?? 'ospite'}`

function loadLocal(): Local {
  try {
    const raw = localStorage.getItem(localKey())
    if (raw) return JSON.parse(raw) as Local
  } catch {
    /* niente salvataggio o dati rovinati: si usano i valori di base */
  }
  return {}
}

function saveLocal(local: Local) {
  try {
    if (local.name || local.avatar) localStorage.setItem(localKey(), JSON.stringify(local))
    else localStorage.removeItem(localKey())
  } catch {
    /* archiviazione bloccata: resta il valore del backend */
  }
}

const isFrontAvatar = (id: string | undefined): id is string => !!id && avatars.some((a) => a.id === id)

// ---------- Lettura ----------
const current = () => {
  const username = getSession()?.username
  return known && known.username === username ? known : null
}

/** Il nome mostrato e il codice dell'immagine (vuoto = ritratto di base). */
export function profileView(): { name: string; avatar: string | undefined } {
  const p = current()
  const local = loadLocal()
  const username = getSession()?.username?.trim() ?? ''
  const name = p?.displayName || (isDemoSession() || !p ? local.name : undefined) || username
  const avatar = isFrontAvatar(p?.avatar) ? p!.avatar : local.avatar
  return { name, avatar }
}

/** L'email dell'account, se il profilo è stato letto. */
export const profileEmail = () => current()?.email ?? null

/** Dopo il cambio email (PUT /me/email). */
export function setProfileEmail(email: string) {
  const p = current()
  if (!p) return
  known = { ...p, email }
  changed()
}

type ProfileResponse = { username: string; displayName: string; avatar: string; email?: string | null }

const store = (r: ProfileResponse) => {
  known = { username: r.username, displayName: r.displayName, avatar: r.avatar, email: r.email ?? null }
  changed()
}

/** Rilegge il profilo dal backend; se nel browser c'è un nome o un'immagine di prima, li manda una volta. */
export async function refreshProfile() {
  if (!getSession() || isDemoSession()) return
  try {
    const p = await authedRequest<ProfileResponse>('GET', '/me/profile')
    store(p)
    const local = loadLocal()
    // Il nome scelto prima che ci fosse l'API: lo mandiamo se il backend ha ancora quello dell'account e se è valido.
    const name = local.name && local.name !== p.displayName && p.displayName === p.username && !validateName(local.name) ? local.name : p.displayName
    const avatar = isFrontAvatar(local.avatar) && local.avatar !== p.avatar ? local.avatar : p.avatar
    if (name !== p.displayName || avatar !== p.avatar) await updateProfile(name, avatar).catch(() => undefined)
    else if (local.name) saveLocal({ avatar: local.avatar }) // nome già sul backend: nel browser non serve più
  } catch {
    /* resta il nome dell'account: nome e immagine non bloccano il gioco */
  }
}

/** Salva nome e immagine. Lancia ApiError (messaggio già tradotto) se il backend rifiuta il nome. */
export async function updateProfile(name: string, avatar: string): Promise<void> {
  const displayName = name.trim()
  if (isDemoSession()) {
    saveLocal({ name: displayName, avatar })
    return changed()
  }
  try {
    store(await authedRequest<ProfileResponse>('PUT', '/me/profile', { displayName, avatar }))
    saveLocal({})
  } catch (err) {
    if (!(err instanceof ApiError) || err.fieldErrors.avatar?.code !== 'validation.avatar.unknown') throw err
    // Il backend non conosce ancora questa immagine: mandiamo il nome con quella che ha già, l'immagine resta qui.
    const kept = current()?.avatar ?? avatar
    store(await authedRequest<ProfileResponse>('PUT', '/me/profile', { displayName, avatar: kept }))
    saveLocal({ avatar })
    changed()
  }
}

// ---------- React ----------
function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}

/** Fa ridisegnare il componente quando nome o immagine cambiano. */
export const useProfileVersion = () => useSyncExternalStore(subscribe, () => version, () => 0)

/** Legge il profilo all'ingresso nell'app e quando cambia l'account. */
export function useProfileSync() {
  const username = getSession()?.username
  useEffect(() => {
    void refreshProfile()
  }, [username])
}

// ---------- Regole del nome (UpdateProfileRequest: come il nome dell'account) ----------
/** Lunghezza massima del nome del profilo (come il nome dell'account). */
export const NAME_MAX = USERNAME_MAX
const NAME_RE = new RegExp(`^[A-Za-z0-9_.-]{${USERNAME_MIN},${USERNAME_MAX}}$`)
/** La regola del nome del profilo in frase, nella lingua del sito. */
export const nameHint = () => translate('validation.display_name.pattern')

/** Testo dell'errore se il nome non va bene, altrimenti stringa vuota. */
export const validateName = (name: string) => (NAME_RE.test(name.trim()) ? '' : nameHint())
