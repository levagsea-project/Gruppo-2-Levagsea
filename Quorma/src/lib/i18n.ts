// La lingua del sito: inglese (americano) la prima volta, poi quella scelta in Profilo > Impostazioni.
// I testi restano scritti in italiano nel codice e fanno da chiave: tx() li cerca nel dizionario inglese (data/en.ts).
// Se una traduzione manca resta l'italiano, come fa il backend con i testi delle carte.
import { useSyncExternalStore } from 'react'
import { en } from '../data/en'

/** Le lingue del sito: inglese (americano) e italiano. */
export type Lang = 'en' | 'it'
/** Le lingue da proporre nelle Impostazioni, ognuna con il suo nome. */
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'it', label: 'Italiano' },
  { id: 'en', label: 'English (US)' },
]

const KEY = 'quorma.lingua'
const DEFAULT: Lang = 'en'

// Le pagine pubbliche arrivano come HTML già pronto in inglese: il primo disegno nel browser deve essere uguale, quindi
// lì la lingua salvata si applica subito dopo (initLang). L'area di gioco non è pre-generata e la usa dall'inizio.
let current: Lang = typeof window !== 'undefined' && /^\/(app|backoffice)(\/|$)/.test(window.location.pathname) ? stored() : DEFAULT
const listeners = new Set<() => void>()

function stored(): Lang {
  try {
    return localStorage.getItem(KEY) === 'it' ? 'it' : DEFAULT
  } catch {
    return DEFAULT
  }
}

function apply(lang: Lang) {
  if (lang === current) return
  current = lang
  listeners.forEach((notify) => notify())
}

/** Applica la lingua salvata: si chiama quando la pagina pubblica è già stata collegata al suo HTML. */
export const initLang = () => apply(stored())

/** Cambia lingua e la ricorda in questo browser. */
export function setLang(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang)
  } catch {
    // archiviazione bloccata: la scelta vale finché la pagina resta aperta
  }
  apply(lang)
}

/** La lingua attuale (fuori da React; nei componenti si usa `useLang`). */
export const getLang = () => current
/** Aggiunge traduzioni caricate solo dove servono (il backoffice). Quelle del sito vincono. */
export function addTranslations(more: Record<string, string>) {
  for (const [key, text] of Object.entries(more)) if (!(key in en)) en[key] = text
}

/** Per numeri e date. */
export const locale = () => (current === 'it' ? 'it-IT' : 'en-US')
/** Per l'header Accept-Language: prima la lingua scelta, poi l'italiano che ogni testo ha. */
export const acceptLanguage = () => (current === 'it' ? 'it' : 'en-US,en;q=0.9,it;q=0.5')

/**
 * Chiama `notify` a ogni cambio di lingua.
 * @returns la funzione per smettere di ascoltare
 */
export function subscribeLang(notify: () => void) {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}

/** La lingua attuale; chi la legge si ridisegna quando cambia. */
export const useLang = () => useSyncExternalStore(subscribeLang, getLang, () => DEFAULT)

/** Il testo nella lingua attuale. I segnaposto {0}, {1}… prendono i valori passati, nell'ordine. */
export function tx(text: string, ...args: unknown[]): string {
  const found = current === 'en' ? (en[text] ?? text) : text
  return args.length ? found.replace(/\{(\d+)\}/g, (all, i: string) => (Number(i) < args.length ? String(args[Number(i)] ?? '') : all)) : found
}

const translated = new WeakSet<object>() // già passati da txAll: rileggerli li fisserebbe in una lingua

const ID = /^[a-z][a-z-]*$/ // una parola minuscola è un identificativo ('sfida', 'mazzi'), non un testo

/** Per i dati scritti fuori dai componenti: ogni testo si traduce quando viene letto, così segue il cambio di lingua. */
export function txAll<T>(value: T): T {
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype) return value
  if (translated.has(value as object)) return value
  const out = (Array.isArray(value) ? [] : {}) as Record<string, unknown>
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof v === 'string' && !ID.test(v)) Object.defineProperty(out, key, { get: () => tx(v), enumerable: true, configurable: true })
    else out[key] = v !== null && typeof v === 'object' ? txAll(v) : v
  }
  translated.add(out)
  return out as T
}
