import { useCallback, useEffect, useRef, useState } from 'react'
import { getSession, isDemoSession } from '../lib/auth'
import { listFriendRequests } from '../lib/trades'

const POLL_MS = 60_000 // le richieste di amicizia arrivano di rado

/**
 * Quante richieste di amicizia ricevute aspettano una risposta: il numero sul pulsante Amici (e sull'icona del telefono).
 * Come useTradeAlert: si rilegge finché la scheda è visibile e quando ci si torna; un errore non si mostra.
 */
export function useFriendAlert() {
  const [pending, setPending] = useState(0)
  const seq = useRef(0)

  const reload = useCallback(() => {
    if (isDemoSession() || !getSession()) return
    const current = ++seq.current
    listFriendRequests()
      .then((r) => {
        if (current === seq.current) setPending(r.received.length)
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

  return { friendRequests: pending, reloadFriendRequests: reload }
}
