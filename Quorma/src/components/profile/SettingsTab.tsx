import { useEffect, useState } from 'react'
import type { Settings } from '../../data/profile'
import { defaultSettings, speeds } from '../../data/profile'
import { applySettings, loadSettings, saveSettings } from '../../lib/settings'
import AccountRows from './AccountRows'
import SettingsCard from './SettingsCard'
import SettingRow from './SettingRow'
import Toggle from './Toggle'
import Segmented from './Segmented'
import Slider from './Slider'
import { LANGS, setLang, tx, useLang } from '../../lib/i18n'

/**
 * Scheda "Impostazioni": quattro riquadri + RIPRISTINA / SALVA.
 * SALVA le manda all'account (PUT /me/settings) e ne tiene una copia nel browser.
 * Funzionano davvero velocità, movimento e contrasto: si vedono subito e, senza Salva, uscendo tornano come prima.
 * Le opzioni senza una funzione dietro (audio, mani, conferma) restano visibili ma non premibili.
 */
export default function SettingsTab() {
  const [s, setS] = useState<Settings>(loadSettings)
  const [message, setMessage] = useState('')
  const lang = useLang()

  useEffect(() => applySettings(s), [s])
  useEffect(() => () => applySettings(loadSettings()), [])

  // set('speed', 'Veloce') cambia solo quel valore e tiene gli altri.
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setS((old) => ({ ...old, [key]: value }))
    setMessage('')
  }

  const save = async () => {
    const result = await saveSettings(s)
    setMessage(result === 'account' ? tx('Impostazioni salvate.') : result === 'browser' ? tx('Impostazioni salvate solo su questo browser.') : tx('Non è stato possibile salvare.'))
    setTimeout(() => setMessage(''), 2500)
  }

  return (
    <div className="pf-settings">
      <div className="pf-cards">
        <div className="pf-col">
          <SettingsCard title="Account">
            {/* Email e password: PUT /me/email e PUT /me/password, con un modulo sotto la riga */}
            <AccountRows />
            {/* Si applica e si ricorda subito: non aspetta Salva */}
            <SettingRow label={tx('Lingua')} hint={tx('Alcuni testi delle carte sono ancora solo in italiano')}>
              <Segmented
                options={LANGS.map((l) => l.label)}
                value={LANGS.find((l) => l.id === lang)!.label}
                label={tx('Lingua')}
                onChange={(v) => {
                  setLang(LANGS.find((l) => l.label === v)!.id)
                  void saveSettings(loadSettings()) // la lingua arriva subito anche all'account
                }}
              />
            </SettingRow>
          </SettingsCard>

          <SettingsCard title={tx('Partita')}>
            <SettingRow label={tx('Velocità delle animazioni')} hint={tx('Quanto velocemente si svolgono i turni')}>
              <Segmented options={speeds} value={s.speed} label={tx('Velocità delle animazioni')} onChange={(v) => set('speed', v)} />
            </SettingRow>
            <SettingRow label={tx('Mostra le mani di poker')} hint={tx('Opzione non disponibile')}>
              <Toggle checked={false} label={tx('Mostra le mani di poker')} disabled />
            </SettingRow>
            <SettingRow label={tx('Conferma prima di giocare')} hint={tx('Opzione non disponibile')}>
              <Toggle checked={false} label={tx('Conferma prima di giocare')} disabled />
            </SettingRow>
          </SettingsCard>
        </div>

        <div className="pf-col">
          <SettingsCard title="Audio">
            <SettingRow label={tx('Musica')} hint={tx('Il gioco non ha audio')}>
              <Slider value={0} label={tx('Volume della musica')} disabled />
            </SettingRow>
            <SettingRow label={tx('Effetti')} hint={tx('Il gioco non ha audio')}>
              <Slider value={0} label={tx('Volume degli effetti')} disabled />
            </SettingRow>
            <SettingRow label={tx('Silenzia tutto')} hint={tx('Il gioco non ha audio')}>
              <Toggle checked={false} label={tx('Silenzia tutto')} disabled />
            </SettingRow>
          </SettingsCard>

          <SettingsCard title={tx('Accessibilità')}>
            <SettingRow label={tx('Riduci il movimento')} hint={tx('Ferma bagliori, scintille e giri delle carte')}>
              <Toggle checked={s.reduceMotion} label={tx('Riduci il movimento')} onChange={(v) => set('reduceMotion', v)} />
            </SettingRow>
            <SettingRow label={tx('Contrasto elevato')} hint={tx('Testi e bordi più marcati')}>
              <Toggle checked={s.highContrast} label={tx('Contrasto elevato')} onChange={(v) => set('highContrast', v)} />
            </SettingRow>
          </SettingsCard>
        </div>
      </div>

      <div className="pf-actions">
        <span role="status" className="pf-saved">{message}</span>
        <button type="button" className="q-btn q-btn--acciaio" onClick={() => { setS(defaultSettings); setMessage('') }}>
          <span className="q-btn__in">{tx('Ripristina')}</span>
        </button>
        <button type="button" className="q-btn q-btn--argento" onClick={() => void save()}>
          <span className="q-btn__in">{tx('Salva')}</span>
        </button>
      </div>
    </div>
  )
}
