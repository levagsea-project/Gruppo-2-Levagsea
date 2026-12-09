import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router'

/** Lo stato dell'editor: modifiche non salvate e salvataggio in corso. */
export type EditorStatus = { dirty: boolean; saving: boolean }
/** L'editor senza modifiche in sospeso. */
export const EDITOR_CLEAN: EditorStatus = { dirty: false, saving: false }

/**
 * Protegge le modifiche non salvate dell'editor su ogni uscita. Ogni pagina dell'app ha il suo indirizzo,
 * quindi basta il router: menu, schede, Annulla, Indietro e Avanti del browser passano tutti di qui
 * e chiedono la stessa conferma (LeaveDialog). Chiusura o ricarica della scheda: avviso del browser (beforeunload).
 * Durante un salvataggio l'uscita aspetta l'esito: se riesce si va dove avevi chiesto, se fallisce si chiede conferma.
 */
export function useLeaveGuard() {
  const [status, setStatus] = useState<EditorStatus>(EDITOR_CLEAN)
  const [asking, setAsking] = useState(false)
  const pending = useRef<(() => void) | null>(null)
  const pass = useRef(false) // un'uscita già decisa (dopo il salvataggio): non va bloccata
  const active = status.dirty || status.saving

  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    if (pass.current) {
      pass.current = false
      return false
    }
    return active && currentLocation.pathname !== nextLocation.pathname
  })

  const runPending = useCallback(() => {
    const action = pending.current
    pending.current = null
    setAsking(false)
    action?.()
  }, [])

  useEffect(() => {
    if (blocker.state !== 'blocked') return
    pending.current = () => blocker.proceed()
    setAsking(true)
  }, [blocker])

  // Un salvataggio fallito senza modifiche da perdere: non c'è nulla da confermare.
  useEffect(() => {
    if (asking && !status.dirty && !status.saving) runPending()
  }, [asking, status, runPending])

  useEffect(() => {
    if (!active) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = '' // serve ai browser meno recenti; il testo dell'avviso lo decide il browser
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [active])

  const stay = () => {
    pending.current = null
    setAsking(false)
    if (blocker.state === 'blocked') blocker.reset()
  }

  /** Salvataggio riuscito: si va dove l'utente aveva chiesto nel frattempo, altrimenti a `fallback`. */
  const finishSave = (fallback: () => void) => {
    const action = pending.current
    pending.current = null
    setAsking(false)
    if (action) return action()
    pass.current = true
    fallback()
  }

  return { reportEditor: setStatus, stay, confirmLeave: runPending, finishSave, askingToLeave: asking && !status.saving }
}
