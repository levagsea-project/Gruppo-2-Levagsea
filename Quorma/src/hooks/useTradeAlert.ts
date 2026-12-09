import { useCallback, useEffect, useRef, useState } from 'react'
import { getSession, isDemoSession } from '../lib/auth'
import { listPendingReceived } from '../lib/trades'

const POLL_MS = 30_000 // le proposte cambiano meno spesso delle sfide: si rileggono più di rado

/**
 * Quante proposte di scambio ricevute aspettano una risposta: accende le "braci" sulla voce Scambi.
 * Come le sfide (useChallengeAlert): si rilegge finché la scheda è visibile e quando ci si torna; un errore non si mostra.
 */
export function useTradeAlert() {
  const [pending, setPending] = useState(0)
  const seq = useRef(0) // scarta le risposte arrivate dopo una lettura più recente

  const reload = useCallback(() => {
    if (isDemoSession() || !getSession()) return
    const current = ++seq.current
    listPendingReceived()
      .then((n) => {
        if (current === seq.current) setPending(n)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    reload()
    const timer = window.setInterval(() => {
      if (!document.hidden) reload()
    }, POLL_MS)
    const onVisible = () => {
      if (!document.hidden) reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [reload])

  return { pendingTrades: pending, reloadTrades: reload }
}
