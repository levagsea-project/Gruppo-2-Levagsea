// Saldo del giocatore, letto dal backend (GET /wallet). Resta solo in memoria: nel browser non si salva,
// così non può sopravvivere a un saldo cambiato altrove. null = non ancora letto, oppure lettura non riuscita.
// Insieme al saldo arriva nextSeriesReward: i crediti che paga la prossima Classificata di oggi (0 = finiti per oggi).
import { useEffect, useSyncExternalStore } from 'react'
import { authedRequest, getSession, isDemoSession } from './auth'
import { getLang } from './i18n'

const listeners = new Set<() => void>()
let known: { username: string; credits: number; nextReward: number | null } | null = null
let version = 0 // cresce a ogni saldo ricevuto: una lettura partita prima non può sovrascriverne uno più recente
let receivedAt = 0 // quando è arrivato l'ultimo saldo
const PAGE_FRESH_MS = 15_000 // cambiando pagina, un saldo più giovane di così non si rilegge

/** "4.800" ("4,800" in inglese): in italiano toLocaleString non separa le migliaia sotto 10.000, il design sì. */
export const formatCredits = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, getLang() === 'it' ? '.' : ',')

const mine = () => (known && known.username === getSession()?.username ? known : null)
const read = () => mine()?.credits ?? null
const readReward = () => mine()?.nextReward ?? null

/**
 * Imposta il saldo appena ricevuto dal backend e avvisa chi lo mostra.
 * @param credits le Schegge del giocatore
 * @param nextReward le Schegge della prossima Classificata di oggi; se manca resta l'ultimo valore
 */
export function setBalance(credits: number, nextReward: number | null = mine()?.nextReward ?? null) {
  const username = getSession()?.username
  if (!username) return
  version++
  receivedAt = Date.now()
  known = { username, credits, nextReward }
  listeners.forEach((notify) => notify())
}

/** Rilegge il saldo. Se non riesce resta l'ultimo valore ricevuto in questa sessione. */
export async function refreshBalance() {
  if (!getSession() || isDemoSession()) return
  const startedAt = version
  try {
    const { credits, nextSeriesReward } = await authedRequest<{ credits: number; nextSeriesReward?: number }>('GET', '/wallet')
    if (startedAt === version && Number.isFinite(credits)) setBalance(credits, Number.isFinite(nextSeriesReward) ? nextSeriesReward! : null)
  } catch {
    /* la barra mostra il trattino e a decidere un acquisto resta il backend */
  }
}

/** Tiene aggiornato il saldo: a ogni cambio di pagina e quando si torna sulla scheda (premi, scambi, altri dispositivi).
 *  Girando tra le pagine si rilegge solo se il saldo ha più di 15 secondi: acquisti e premi lo rileggono comunque subito. */
export function useWalletSync(page: string) {
  useEffect(() => {
    if (!mine() || Date.now() - receivedAt > PAGE_FRESH_MS) void refreshBalance()
  }, [page])
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden) void refreshBalance()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])
}

function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}

/** Il saldo attuale; la pagina si aggiorna da sola quando cambia. */
export const useBalance = () => useSyncExternalStore(subscribe, read, () => null)

/** I crediti della prossima Classificata di oggi (0 = finiti per oggi); null se non ancora letti. */
export const useNextSeriesReward = () => useSyncExternalStore(subscribe, readReward, () => null)
