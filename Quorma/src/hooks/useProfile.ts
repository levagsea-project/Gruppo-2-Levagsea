import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Game, Series } from '../data/profile'
import { ApiError, GENERIC } from '../lib/api'
import { isDemoSession } from '../lib/auth'
import { loadGameDetail, loadHistory, toSeriesList } from '../lib/matches'
import type { SeriesResponse } from '../lib/series'
import { computeOverview, getMyStats, overviewFromStats, type StatsResponse } from '../lib/stats'
import { useLang } from '../lib/i18n'

/** Lo stato di un caricamento del profilo: in corso, pronto o fallito. */
export type ProfileState = 'loading' | 'ready' | 'error'

/**
 * Storico e statistiche del giocatore, a ogni apertura del profilo: lo storico da GET /matches, le statistiche da
 * GET /me/stats (su tutte le serie). Se le statistiche non arrivano si calcolano dallo storico; in quel caso
 * loadDetail (il dettaglio di una partita dal replay) aggiorna anche le mani.
 */
export function useProfile() {
  const [list, setList] = useState<SeriesResponse[]>([])
  const [state, setState] = useState<ProfileState>('loading')
  const [error, setError] = useState('')
  const [complete, setComplete] = useState(true)
  const [stats, setStats] = useState<StatsResponse | null>(null) // null = dallo storico
  const [attempt, setAttempt] = useState(0) // incrementarlo rilegge lo storico
  const [version, setVersion] = useState(0) // incrementato quando il browser impara il dettaglio di una partita

  useEffect(() => {
    if (isDemoSession()) {
      setState('ready') // modalità demo: niente backend, storico vuoto
      return
    }
    let current = true
    setState('loading')
    getMyStats()
      .then((s) => current && setStats(s))
      .catch(() => current && setStats(null)) // restano quelle calcolate dallo storico
    loadHistory()
      .then((h) => {
        if (!current) return
        setList(h.list)
        setComplete(h.complete)
        setState('ready')
      })
      .catch((err) => {
        if (!current) return
        setError(err instanceof ApiError ? err.message : GENERIC)
        setState('error')
      })
    return () => {
      current = false
    }
  }, [attempt])

  const lang = useLang() // le serie hanno testi già tradotti (modalità)
  // version tra le dipendenze: dopo un loadDetail le serie si rileggono con il nuovo dettaglio
  const series = useMemo(() => toSeriesList(list), [list, version, lang])
  const overview = useMemo(() => (stats ? overviewFromStats(stats) : computeOverview(series)), [stats, series])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  const loadDetail = useCallback(async (s: Series, g: Game) => {
    await loadGameDetail(s, g)
    setVersion((v) => v + 1)
  }, [])

  return { state, error, complete, series, overview, reload, loadDetail }
}
