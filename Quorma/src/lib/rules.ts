// Il regolamento (GET /ruleset) e i numeri del gioco (GET /glossary), pubblici, nella lingua di Accept-Language
// (l'italiano fa da riserva). Il backend risponde con ETag e Cache-Control: no-cache: il browser rimanda da solo
// If-None-Match e un 304 riusa la copia che ha già. Qui teniamo in memoria una risposta per lingua.
import { useCallback, useEffect, useState } from 'react'
import { request } from './api'
import { getLang, useLang } from './i18n'

export type Rule = {
  number: string // "7.3.1"
  anchor: string // "r-7.3.1": l'ancora della pagina, anche per i link «§» dell'Arbitro
  title: string | null // le regole con un titolo lo ripetono in grassetto all'inizio del testo
  text: string // Markdown: paragrafi, elenchi, tabelle, **grassetto**
  provisional: boolean // contiene un numero provvisorio, da fissare con il playtesting
  examples: string[]
}

export type RuleSection = {
  number: string // "7" o "7.3"
  anchor: string // "s-7"
  title: string
  parent: string | null // numero della sezione che la contiene, null per le sezioni principali
  summary: string | null // «In breve», solo nelle sezioni principali
  rules: Rule[]
}

export type Ruleset = { version: string; hash: string; locale: string; note: string | null; sections: RuleSection[] }

export type HandType = { code: string; labelKey: string; multiplierPermille: number; multiplier: string }

export type Glossary = {
  revision: string
  rulesetVersion: string
  startingLife: number
  mitigationFloorPermille: number
  subfactionAdvantage: { strong: number; weak: number } // per-mille
  handTypes: HandType[] // dalla più debole alla più forte; NONE (nessuna mano) in fondo
}

const cache = new Map<string, Promise<unknown>>()

function load<T>(path: string): Promise<T> {
  const key = `${path}|${getLang()}`
  let pending = cache.get(key) as Promise<T> | undefined
  if (!pending) {
    pending = request<T>('GET', path)
    pending.catch(() => cache.delete(key)) // un errore non resta in memoria: «Riprova» richiama il backend
    cache.set(key, pending)
  }
  return pending
}

export const getRuleset = () => load<Ruleset>('/ruleset')
export const getGlossary = () => load<Glossary>('/glossary')

export type RulesState =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; ruleset: Ruleset; glossary: Glossary }

/** Regolamento e glossario insieme; si rileggono quando cambia la lingua. */
export function useRules() {
  const lang = useLang()
  const [data, setData] = useState<RulesState>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let current = true
    setData({ state: 'loading' })
    Promise.all([getRuleset(), getGlossary()])
      .then(([ruleset, glossary]) => current && setData({ state: 'ready', ruleset, glossary }))
      .catch((err: unknown) => current && setData({ state: 'error', message: err instanceof Error ? err.message : '' }))
    return () => {
      current = false
    }
  }, [lang, attempt])

  const reload = useCallback(() => setAttempt((n) => n + 1), [])
  return { ...data, reload }
}
