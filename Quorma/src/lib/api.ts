// Chiamate al backend e traduzione dei suoi errori.
//
// Il backend non manda mai testo per il giocatore: ogni errore ha un `code` (es. "auth.invalid_credentials")
// che è una chiave di QUORMA-backend-engine/data/labels/<lingua>.json. Leggiamo le frasi da lì, così restano
// sempre allineate al backend. Forma della risposta (ProblemDetail, RFC 9457):
//   { status, detail, code }                          errori normali (detail ripete il code)
//   { status, detail, code: "validation.failed",
//     fieldErrors: { campo: { code, params } } }      400 di validazione, un errore per campo
// `params` riempie i segnaposto {min}, {max}, {value} della frase.
import labelsEn from '../../../QUORMA-backend-engine/data/labels/en.json'
import labelsIt from '../../../QUORMA-backend-engine/data/labels/it.json'
import { acceptLanguage, getLang, subscribeLang, tx } from './i18n'

const LABELS: Record<'it' | 'en', Record<string, string>> = { it: labelsIt, en: labelsEn }
/** La frase di un'etichetta del backend nella lingua del sito (italiano se manca); undefined se non esiste. */
export const label = (code: string): string | undefined => LABELS[getLang()][code] ?? LABELS.it[code]

// Indirizzo del backend senza "/" finale. Di base /api sullo stesso sito: il proxy di Vite in sviluppo, e Caddy in
// produzione, tolgono il prefisso e inoltrano al backend. VITE_API_URL punta a un backend diverso, che il browser chiama
// direttamente (CORS: l'origine deve essere in cors.allowed-origins, di default http://localhost:5173 e 127.0.0.1:5173).
const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '')

/** Il messaggio quando il backend non risponde affatto (rete, server spento). Segue la lingua del sito. */
export let UNREACHABLE = ''
/** Il messaggio per un errore senza frase propria (codice sconosciuto, risposta inattesa). Segue la lingua del sito. */
export let GENERIC = ''
const updateMessages = () => {
  UNREACHABLE = tx('Server non raggiungibile. Riprova tra poco.')
  GENERIC = tx('Qualcosa è andato storto. Riprova.')
}
updateMessages()
subscribeLang(updateMessages) // seguono il cambio di lingua

/** I valori dei segnaposto di una frase del backend (`{min}`, `{max}`, `{value}`…). */
export type Params = Record<string, unknown>
/** Un errore del backend su un campo o su una regola: il codice dell'etichetta e i valori per i segnaposto. */
export type FieldError = { code: string; params?: Params }

/** Frase, nella lingua del sito, per un codice del backend; se il codice è sconosciuto, un messaggio generico. */
export function translate(code: string | null | undefined, params: Params = {}): string {
  const text = code ? label(code) : undefined
  if (!text) return GENERIC
  return text.replace(/\{(\w+)\}/g, (all, key: string) => (key in params ? String(params[key]) : all))
}

/**
 * Un errore del backend (o della rete, con `status` 0), con la frase già tradotta in `message`.
 *
 * Per sapere che cosa è successo si guarda `code` (es. `engine.unavailable`), non il testo.
 */
export class ApiError extends Error {
  /** Lo stato HTTP; 0 se il backend non ha risposto. */
  status: number
  /** Il codice dell'errore (es. `room.already_open`), `null` se la risposta non ne aveva uno. */
  code: string | null
  /** Gli errori di validazione, uno per campo del modulo. */
  fieldErrors: Record<string, FieldError>
  /** Le regole violate, una per voce (es. mazzo non valido: "deck.size", "deck.creature_count"...). */
  errors: FieldError[]
  /** Il corpo dell'errore com'è arrivato: il backoffice ci legge reason e report. */
  details: Record<string, unknown>

  constructor(status: number, code: string | null, message: string, fieldErrors: Record<string, FieldError> = {}, errors: FieldError[] = [], details: Record<string, unknown> = {}) {
    super(message)
    this.status = status
    this.code = code
    this.fieldErrors = fieldErrors
    this.errors = errors
    this.details = details
  }
}

type RequestOptions = { body?: unknown; token?: string; headers?: Record<string, string> }

/** Chiama il backend e restituisce il JSON; in caso di errore lancia ApiError con il messaggio già tradotto. */
export async function request<T>(method: string, path: string, { body, token, headers: extra }: RequestOptions = {}): Promise<T> {
  // Lingua dei testi delle carte (nome, testo di colore, nome del set): il backend usa la prima lingua che la carta ha e
  // ripiega sull'italiano carta per carta (textLocale).
  const headers: Record<string, string> = { 'Accept-Language': acceptLanguage(), ...extra }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`

  let res: Response
  try {
    res = await fetch(API_URL + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    // Rete assente, backend spento o origine non ammessa dal CORS: il browser non distingue i casi.
    throw new ApiError(0, null, UNREACHABLE)
  }

  const data = await res.json().catch(() => null)
  if (res.ok) return data as T

  const code: string | null = typeof data?.code === 'string' ? data.code : null
  const fieldErrors: Record<string, FieldError> = data?.fieldErrors ?? {}
  const errors: FieldError[] = Array.isArray(data?.errors) ? data.errors : []
  // «Dati non validi» non dice cosa correggere: se il backend ha indicato il campo, il messaggio è la sua regola
  // (es. «al massimo 64 caratteri»). I moduli che mostrano l'errore accanto al campo leggono comunque fieldErrors.
  const firstField = Object.values(fieldErrors).find((e) => e && label(e.code))
  let message: string
  if (code === 'validation.failed' && firstField) message = translate(firstField.code, firstField.params)
  else if (code && label(code)) message = translate(code)
  else if (res.status >= 500 || !data) message = UNREACHABLE
  else message = GENERIC
  throw new ApiError(res.status, code, message, fieldErrors, errors, data ?? {})
}
