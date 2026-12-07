import { useEffect, useId, useRef, useState } from 'react'
import { tx } from '../../lib/i18n'
import {
  ACCESS_LABEL,
  applyPreset,
  clampWindow,
  clearKey,
  explain,
  listModels,
  PRESETS,
  presetById,
  testConnection,
  WINDOW_MAX,
  WINDOW_MIN,
  type CheckResult,
  type Settings,
} from './bot'

type Props = {
  settings: Settings
  isPhone: boolean
  canCancel: boolean
  onSave: (s: Settings) => void
  onCancel: () => void
}

// Le impostazioni del modello che scrive le risposte dell'Arbitro. Le funzioni (provider, prova, elenco dei modelli,
// salvataggio della chiave) sono del bot (./bot); qui c'è solo la loro forma nella grafica del sito.
export default function ArbitroSettings({ settings, isPhone, canCancel, onSave, onCancel }: Props) {
  const id = useId()
  // Su telefono un provider locale (Ollama, LM Studio) non funziona: invece di partire da quello, che il bot mette di
  // base, si parte da «Nessun modello», che risponde con le regole trovate senza chiave.
  const [draft, setDraft] = useState(() => {
    const p = presetById(settings.preset)
    return isPhone && p.local && p.adapter !== 'none' ? applyPreset(settings, 'none') : settings
  })
  const [showKey, setShowKey] = useState(false)
  const [loaded, setLoaded] = useState<{ preset: string; names: string[] } | null>(null)
  const [busy, setBusy] = useState<'' | 'models' | 'test'>('')
  const [status, setStatus] = useState<CheckResult | { ok: boolean; message: string } | null>(null)
  const pending = useRef<AbortController | null>(null)

  useEffect(() => () => pending.current?.abort(), [])

  // un altro provider o indirizzo rende vecchi l'ultima prova e l'elenco dei modelli
  const forgetCheck = () => {
    pending.current?.abort()
    setStatus(null)
    setBusy('')
  }

  const run = async (kind: 'models' | 'test') => {
    pending.current?.abort()
    const ctl = new AbortController()
    pending.current = ctl
    setBusy(kind)
    setStatus(null)
    try {
      if (kind === 'models') {
        const names = await listModels(draft, ctl.signal)
        setLoaded({ preset: draft.preset, names })
        setStatus({ ok: names.length > 0, message: names.length ? tx('{0} modelli trovati.', names.length) : tx('Nessun modello trovato.') })
      } else {
        setStatus(await testConnection(draft, ctl.signal))
      }
    } catch (e) {
      if (!ctl.signal.aborted) setStatus({ ok: false, ...explain(e, draft) })
    } finally {
      if (pending.current === ctl) setBusy('')
    }
  }

  const preset = presetById(draft.preset)
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setDraft((s) => ({ ...s, [k]: v }))
  const hasModel = preset.adapter !== 'none'
  // Ollama e LM Studio girano sul computer del giocatore: dal telefono «localhost» è il telefono
  const offOnPhone = (p: (typeof PRESETS)[number]) => isPhone && p.local && p.adapter !== 'none'
  const suggestions = loaded?.preset === draft.preset && loaded.names.length ? loaded.names : preset.models

  return (
    <form
      className="arb-impostazioni"
      onSubmit={(e) => {
        e.preventDefault()
        onSave({ ...draft, window: clampWindow(draft.window) })
      }}
    >
      <p className="arb-impostazioni__intro">
        {tx('Le risposte le scrive il modello che scegli tu. La chiave resta in questo browser e va solo al provider scelto.')}
      </p>

      <fieldset className="arb-campo">
        <legend className="r-etichetta">{tx('Provider')}</legend>
        <div className="arb-provider" role="radiogroup">
          {PRESETS.map((p) => (
            <label key={p.id} className="arb-provider__voce" data-off={offOnPhone(p) || undefined}>
              <input
                type="radio"
                name={`${id}-prov`}
                value={p.id}
                checked={draft.preset === p.id}
                disabled={offOnPhone(p)}
                onChange={() => {
                  forgetCheck()
                  setDraft(applyPreset(draft, p.id))
                }}
              />
              <span>{p.label}</span>
            </label>
          ))}
        </div>
        <small className={`arb-accesso arb-accesso--${preset.access}`}>{ACCESS_LABEL[preset.access]}</small>
        {isPhone && <small className="arb-nota">{tx('Ollama e LM Studio girano sul tuo computer: dal telefono non sono raggiungibili.')}</small>}
        {preset.note && <small className="arb-nota">{preset.note}</small>}
        {preset.id === 'ollama' && !isPhone && <code className="arb-codice">OLLAMA_ORIGINS={window.location.origin}</code>}
      </fieldset>

      {hasModel && (
        <>
          <label className="arb-campo">
            <span className="r-etichetta">{tx('Indirizzo')}</span>
            <input
              className="arb-input"
              type="url"
              inputMode="url"
              value={draft.baseURL}
              placeholder={tx('predefinito del provider')}
              spellCheck={false}
              onChange={(e) => {
                forgetCheck()
                set('baseURL', e.target.value.trim())
              }}
            />
          </label>

          <label className="arb-campo">
            <span className="r-etichetta">{tx('Modello')}</span>
            <input
              className="arb-input"
              list={`${id}-modelli`}
              value={draft.model}
              placeholder={tx('nome del modello')}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => set('model', e.target.value.trim())}
            />
            <datalist id={`${id}-modelli`}>
              {suggestions.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </label>

          {(preset.needsKey || preset.id === 'custom') && (
            <div className="arb-campo">
              <label className="r-etichetta" htmlFor={`${id}-key`}>{tx('Chiave API')}</label>
              <div className="arb-chiave">
                <input
                  id={`${id}-key`}
                  className="arb-input"
                  type={showKey ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  value={draft.apiKey}
                  placeholder={preset.keyHint}
                  onChange={(e) => set('apiKey', e.target.value.trim())}
                />
                <button
                  type="button"
                  className="arb-icona"
                  onClick={() => setShowKey((v) => !v)}
                  aria-pressed={showKey}
                  aria-label={showKey ? tx('Nascondi la chiave') : tx('Mostra la chiave')}
                >
                  {showKey ? <EyeOff /> : <Eye />}
                </button>
              </div>
              <div className="arb-riga">
                <label className="arb-spunta">
                  <input type="checkbox" checked={draft.rememberKey} onChange={(e) => set('rememberKey', e.target.checked)} />
                  <span>{tx('Ricorda la chiave su questo dispositivo')}</span>
                </label>
                <button
                  type="button"
                  className="arb-link"
                  onClick={() => {
                    clearKey()
                    set('apiKey', '')
                  }}
                >
                  {tx('Cancella chiave')}
                </button>
              </div>
            </div>
          )}

          <div className="arb-riga arb-riga--prove">
            <button type="button" className="arb-bottone" disabled={busy !== ''} onClick={() => void run('test')}>
              {busy === 'test' ? tx('Prova in corso…') : tx('Prova connessione')}
            </button>
            <button type="button" className="arb-bottone" disabled={busy !== ''} onClick={() => void run('models')}>
              {busy === 'models' ? tx('Carico…') : tx('Carica modelli')}
            </button>
          </div>
          {status && (
            <p className={`arb-esito${status.ok ? ' arb-esito--ok' : ' arb-esito--no'}`} role="status">
              {status.message}
            </p>
          )}

          <div className="arb-riga">
            <label className="arb-campo arb-campo--stretto">
              <span className="r-etichetta">{tx('Scambi ricordati')}</span>
              <input
                className="arb-input"
                type="number"
                min={WINDOW_MIN}
                max={WINDOW_MAX}
                value={draft.window}
                onChange={(e) => set('window', Number(e.target.value))}
              />
            </label>
            <label className="arb-spunta">
              <input type="checkbox" checked={draft.useTools} onChange={(e) => set('useTools', e.target.checked)} />
              <span>{tx('Usa gli strumenti')}</span>
            </label>
          </div>
          {!draft.useTools && (
            <small className="arb-nota">
              {tx('Per i modelli che non sanno usare gli strumenti: le regole trovate arrivano al modello nel testo.')}
            </small>
          )}
        </>
      )}

      <p className="arb-nota arb-privacy">
        {tx('Le regole trovate vengono inviate al tuo provider insieme alla domanda: con un modello locale non lasciano il tuo computer.')}
      </p>

      <div className="arb-impostazioni__azioni">
        {canCancel && (
          <button type="button" className="q-btn q-btn--acciaio" onClick={onCancel}>
            <span className="q-btn__in">{tx('Annulla')}</span>
          </button>
        )}
        <button type="submit" className="q-btn q-btn--argento">
          <span className="q-btn__in">{tx('Salva')}</span>
        </button>
      </div>
    </form>
  )
}

const Eye = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
)
const EyeOff = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6">
    <path d="M3 3l18 18M10.6 5.6A10 10 0 0 1 12 5.5c6.4 0 10 6.5 10 6.5a17 17 0 0 1-3.2 3.9M6.5 7.4C3.7 9.2 2 12 2 12s3.6 6.5 10 6.5c1.6 0 3-.4 4.2-1" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </svg>
)
