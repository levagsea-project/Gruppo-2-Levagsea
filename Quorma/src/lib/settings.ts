// Impostazioni del giocatore: GET e PUT /me/settings, così seguono l'account su ogni dispositivo.
// Nel browser (localStorage) ne resta una copia: serve ad applicare movimento, contrasto e velocità prima che il
// backend risponda, e in modalità demo, dove il backend non c'è.
//
// Lingua: "language" segue l'account come il resto e si applica all'ingresso. Il backend parte da "it" per chi non ha
// mai salvato; chi si registra salva subito la lingua in cui ha usato il sito (AuthDialog), così non la vede cambiare.
import { defaultSettings } from '../data/profile'
import type { Settings } from '../data/profile'
import { authedRequest, getSession, isDemoSession } from './auth'
import { getLang, setLang } from './i18n'

const KEY = 'quorma.settings'
const OLD_BATTLE_SPEED_KEY = 'quorma.battaglia.velocita' // dove stava ×1/×2/×4 prima di /me/settings

// Quanto la velocità scelta accelera o rallenta i turni della battaglia, prima del ×1/×2/×4 della battaglia stessa.
const SPEED: Record<Settings['speed'], { attr: string; rate: number; api: ApiSpeed }> = {
  Lenta: { attr: 'slow', rate: 0.7, api: 'SLOW' },
  Normale: { attr: 'normal', rate: 1, api: 'NORMAL' },
  Veloce: { attr: 'fast', rate: 1.5, api: 'FAST' },
}

type ApiSpeed = 'SLOW' | 'NORMAL' | 'FAST'
type ApiSettings = Omit<Settings, 'speed'> & { speed: ApiSpeed; language: 'it' | 'en' }

const fromApi = (s: ApiSettings): Settings => ({
  music: s.music,
  effects: s.effects,
  muteAll: s.muteAll,
  speed: (Object.keys(SPEED) as Settings['speed'][]).find((k) => SPEED[k].api === s.speed) ?? 'Normale',
  battleSpeed: s.battleSpeed,
  showHands: s.showHands,
  confirmPlay: s.confirmPlay,
  reduceMotion: s.reduceMotion,
  highContrast: s.highContrast,
})

const toApi = (s: Settings): ApiSettings => ({ ...s, speed: SPEED[s.speed]?.api ?? 'NORMAL', language: getLang() })

/** Le impostazioni salvate in questo browser; quelle mancanti prendono il valore di base. */
export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return { ...defaultSettings, ...JSON.parse(raw) }
    const old = Number(localStorage.getItem(OLD_BATTLE_SPEED_KEY))
    if (old >= 1 && old <= 4) return { ...defaultSettings, battleSpeed: old }
  } catch {
    /* niente salvataggio o dati rovinati: si parte dai valori di base */
  }
  return defaultSettings
}

function storeLocal(s: Settings): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
    localStorage.removeItem(OLD_BATTLE_SPEED_KEY)
    return true
  } catch {
    return false
  }
}

const online = () => !!getSession() && !isDemoSession()

/** Salva sull'account e nel browser. 'account' = salvate sul backend; 'browser' = solo qui (backend non raggiunto o demo). */
export async function saveSettings(s: Settings): Promise<'account' | 'browser' | 'failed'> {
  const local = storeLocal(s)
  if (!online()) return local ? 'browser' : 'failed'
  try {
    await authedRequest('PUT', '/me/settings', toApi(s))
    return 'account'
  } catch {
    return local ? 'browser' : 'failed'
  }
}

/** La velocità ×1/×2/×4 scelta durante una battaglia: tiene le altre impostazioni come sono. */
export const saveBattleSpeed = (battleSpeed: number) => saveSettings({ ...loadSettings(), battleSpeed })

/** All'ingresso: legge le impostazioni dell'account, le tiene nel browser e le applica. */
export async function syncSettings() {
  if (!online()) return
  try {
    const api = await authedRequest<ApiSettings>('GET', '/me/settings')
    const s = fromApi(api)
    storeLocal(s)
    applySettings(s)
    if ((api.language === 'it' || api.language === 'en') && api.language !== getLang()) setLang(api.language)
  } catch {
    /* restano quelle di questo browser */
  }
}

/** Porta movimento, contrasto e velocità su :root (styles/preferences.css). Vale solo nell'area di gioco. */
export function applySettings(s: Settings) {
  const root = document.documentElement
  root.dataset.motion = s.reduceMotion ? 'reduced' : 'full'
  root.dataset.contrast = s.highContrast ? 'high' : 'normal'
  root.dataset.speed = SPEED[s.speed]?.attr ?? SPEED.Normale.attr
}

/** Uscendo dall'area di gioco la landing torna com'è. */
export function clearAppliedSettings() {
  const root = document.documentElement
  delete root.dataset.motion
  delete root.dataset.contrast
  delete root.dataset.speed
}

/** Moltiplicatore dei tempi della battaglia, dalla velocità applicata. */
export function battleRate() {
  const attr = document.documentElement.dataset.speed
  return Object.values(SPEED).find((v) => v.attr === attr)?.rate ?? 1
}

/** Movimento ridotto: dall'impostazione del sito o da quella del sistema. */
export const prefersReducedMotion = () =>
  document.documentElement.dataset.motion === 'reduced' || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
