import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router'
import { loadCatalogue, toAdminError, type AdminError, type Catalogue } from '../lib/admin'

/** Quello che ogni pagina del backoffice riceve: i dati, come rileggerli e come dire che un'azione è riuscita. */
export type PageProps = { cat: Catalogue; reload: () => Promise<void>; notify: (message: string) => void }

/** Il catalogo intero. Rileggendolo i dati vecchi restano a schermo: i moduli aperti non si perdono. */
export function useCatalogue() {
  const [cat, setCat] = useState<Catalogue | null>(null)
  const [error, setError] = useState<AdminError | null>(null)
  const last = useRef(0) // vale solo l'ultima lettura partita

  const reload = useCallback(async () => {
    const mine = ++last.current
    try {
      const next = await loadCatalogue()
      if (mine !== last.current) return
      setCat(next)
      setError(null)
    } catch (err) {
      if (mine === last.current) setError(toAdminError(err))
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  return { cat, error, reload }
}

/** Un'azione verso il backend: una alla volta, con il suo errore. Restituisce true se è riuscita. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AdminError | null>(null)
  const running = useRef(false)

  const run = async (work: () => Promise<unknown>): Promise<boolean> => {
    if (running.current) return false
    running.current = true
    setBusy(true)
    setError(null)
    try {
      await work()
      return true
    } catch (err) {
      setError(toAdminError(err))
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  return { busy, error, run, setError }
}

/** Modifiche non salvate: ogni modulo della pagina segnala le sue, uscendo si chiede conferma. */
export function useUnsaved() {
  const dirty = useRef(new Set<string>())
  const report = useCallback((form: string, isDirty: boolean) => {
    if (isDirty) dirty.current.add(form)
    else dirty.current.delete(form)
  }, [])
  const forget = useCallback(() => dirty.current.clear(), [])

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty.current.size > 0 && currentLocation.pathname !== nextLocation.pathname)

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current.size > 0) e.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [])

  return { report, forget, blocker }
}

/** Segnala le modifiche di un modulo alla pagina, e le toglie quando il modulo sparisce. */
export function useReportDirty(report: (form: string, dirty: boolean) => void, form: string, dirty: boolean) {
  useEffect(() => {
    report(form, dirty)
    return () => report(form, false)
  }, [report, form, dirty])
}
