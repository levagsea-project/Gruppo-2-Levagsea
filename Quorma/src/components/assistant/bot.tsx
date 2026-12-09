/* oxlint-disable react/only-export-components -- qui non ci sono componenti: solo il collegamento al bot */
// Il ponte tra la chat di Quorma e il bot dell'Arbitro, che è del servizio degli assistenti
// (QUORMA-backend-engine/assistants/web/src) e qui si usa così com'è: ricerca nel regolamento, chiamata al modello
// del giocatore, istruzioni, controllo dei numeri, impostazioni e messaggi d'errore sono tutti suoi.
// Quorma disegna soltanto l'interfaccia (ArbitroChat, ArbitroSettings, styles/arbitro.css).
//
// Qui cambia solo l'indirizzo: il sito raggiunge il servizio sotto /assistant (proxy di Vite in sviluppo, Caddy in
// produzione, che tolgono il prefisso), mentre la pagina del servizio lo chiama dalla radice.
import { setAuthProvider, type Health } from '../../../../QUORMA-backend-engine/assistants/web/src/api'
import { serviceTokenProvider } from '../../../../QUORMA-backend-engine/assistants/web/src/session'
import { DOMAINS, type DomainConfig } from '../../../../QUORMA-backend-engine/assistants/web/src/domains'
import { RULESET_PATH } from '../../../../QUORMA-backend-engine/assistants/web/src/ruleLinks'

export { makeAdapter } from '../../../../QUORMA-backend-engine/assistants/web/src/adapter'
export type { TurnMeta } from '../../../../QUORMA-backend-engine/assistants/web/src/loop'
export { explain, listModels, testConnection, type CheckResult } from '../../../../QUORMA-backend-engine/assistants/web/src/models'
export { PRESETS, presetById } from '../../../../QUORMA-backend-engine/assistants/web/src/providers'
export { refOfTitle, remarkRuleLinks } from '../../../../QUORMA-backend-engine/assistants/web/src/ruleLinks'
export {
  applyPreset,
  clampWindow,
  clearKey,
  loadSettings,
  saveSettings,
  WINDOW_MAX,
  WINDOW_MIN,
  type Settings,
} from '../../../../QUORMA-backend-engine/assistants/web/src/settings'
export type { Health }

const ASSISTANT_BASE = '/assistant'

// Le partite e le carte del giocatore: l'Arbitro le legge con un token di servizio che il backend dà al giocatore
// collegato (POST /auth/service-token). Il bot lo chiede da sé con la sessione di Quorma («quorma.session», stessa
// origine) e lo rinnova prima che scada; senza sessione non manda nulla e l'Arbitro risponde di accedere.
const SITE_API = (import.meta.env.VITE_API_URL || '/api').replace(/\/+$/, '')
setAuthProvider(serviceTokenProvider(SITE_API))

/** L'Arbitro com'è configurato nel servizio, con l'indirizzo dell'API visto dal sito. */
export const ARBITRO: DomainConfig = { ...DOMAINS.rules, apiBase: `${ASSISTANT_BASE}${DOMAINS.rules.apiBase}` }
/** L'archivista della lore, la seconda scheda dello stesso pannello: stesso servizio, stesse impostazioni. */
export const ARCHIVIO: DomainConfig = { ...DOMAINS.lore, apiBase: `${ASSISTANT_BASE}${DOMAINS.lore.apiBase}` }
export type { DomainConfig, DomainId } from '../../../../QUORMA-backend-engine/assistants/web/src/domains'
export type { HandOff } from '../../../../QUORMA-backend-engine/assistants/web/src/loop'
export { linkedMatch } from '../../../../QUORMA-backend-engine/assistants/web/src/session'

/** Stato del servizio: l'Arbitro risponde solo se ha caricato il regolamento (health.rules.status = "ok"). */
export async function fetchAssistantHealth(signal?: AbortSignal): Promise<Health> {
  const res = await fetch(`${ASSISTANT_BASE}/health`, { headers: { accept: 'application/json' }, signal })
  if (!res.ok) throw new Error(String(res.status))
  return (await res.json()) as Health
}

/**
 * I «§7.8» del bot puntano alla vista del regolamento del servizio (/regole/testo#r-7.8). Nel sito la regola ha la
 * stessa ancora nella pagina Regole: si tiene solo quella («r-7.8»). null per un link che non è una regola.
 */
export function ruleAnchor(href: string | undefined): string | null {
  if (!href?.startsWith(RULESET_PATH)) return null
  const hash = href.split('#')[1]
  return hash ? decodeURIComponent(hash) : null
}

/** Il bot non ha una chiave «già configurato»: la prima apertura della chat mostra le impostazioni. */
const SEEN_KEY = 'quorma.arbitro.configurato'
/** Se la chat è già stata configurata su questo browser (alla prima apertura si mostrano le impostazioni). */
export function isConfigured(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    return false
  }
}
/** Ricorda che la chat è stata configurata: dalle prossime aperture si va dritti alla conversazione. */
export function markConfigured() {
  try {
    localStorage.setItem(SEEN_KEY, '1')
  } catch {
    /* storage vietato: la prossima volta si rivedono le impostazioni */
  }
}
