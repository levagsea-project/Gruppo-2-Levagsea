import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  DEMO_AUTH,
  EMAIL_MAX,
  PASSWORD_HINT,
  PASSWORD_MAX,
  PASSWORD_MIN,
  USERNAME_MAX,
  USERNAME_MIN,
  USERNAME_HINT,
  formErrors,
  login,
  register,
  saveSession,
  validateLogin,
  validateRegister,
  type FieldErrors,
} from '../../lib/auth'
import { tx } from '../../lib/i18n'
import { loadSettings, saveSettings } from '../../lib/settings'

/** Quale finestra: accesso o registrazione. */
export type AuthMode = 'login' | 'signup'

/**
 * Finestra di accesso e registrazione. Si apre su /accedi e /registrati, sopra la landing.
 * Usa <dialog> del browser: blocca il resto della pagina, si chiude con Esc e tiene il focus dentro.
 */
export default function AuthDialog({ mode }: { mode: AuthMode }) {
  const signup = mode === 'signup'
  const navigate = useNavigate()
  const dialogRef = useRef<HTMLDialogElement>(null)

  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [terms, setTerms] = useState(false)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [serverError, setServerError] = useState('')
  const [sending, setSending] = useState(false)

  // Apre la finestra appena la pagina è pronta nel browser.
  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  const close = () => navigate('/', { preventScrollReset: true })

  // Click sullo sfondo scuro (fuori dal riquadro) = chiudi.
  const onBackdrop = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) close()
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const found = signup ? validateRegister({ username, email, password }, terms) : validateLogin({ username, password })
    setErrors(found)
    setServerError('')
    if (Object.keys(found).length > 0) return

    setSending(true)
    try {
      const res = signup ? await register({ username, email, password }) : await login({ username, password })
      // Gli amministratori non giocano e hanno il loro accesso (/backoffice/accedi): qui non si salva niente.
      if (res.role === 'ADMIN') {
        setServerError(tx('Questo account non può giocare.'))
        setSending(false)
        return
      }
      saveSession(res, remember)
      // Un account nuovo parte dalle impostazioni di base del backend (lingua italiana): gli si salva subito la lingua
      // in cui ha usato il sito, altrimenti all'ingresso nell'area di gioco cambierebbe.
      if (signup) await saveSettings(loadSettings())
      navigate('/app')
    } catch (err) {
      // Il backend dice quale campo è sbagliato: l'errore va sotto quel campo, il resto nel riquadro.
      const { fields, message } = formErrors(err)
      setErrors(fields)
      setServerError(message)
      setSending(false)
    }
  }

  // Quando il giocatore corregge un campo, il suo errore sparisce.
  const edit = (name: keyof FieldErrors, set: (v: string) => void) => (v: string) => {
    set(v)
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: undefined }))
  }

  return (
    <dialog
      ref={dialogRef}
      className="l-dialog"
      aria-labelledby="auth-titolo"
      onCancel={(e) => { e.preventDefault(); close() }}
      onClick={onBackdrop}
    >
      <div className="q-tela q-tela--arco">
        <div className="q-tela__in">
          <button type="button" className="l-chiudi" aria-label={tx('Chiudi')} onClick={close}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
          <img className="l-dialog__logo" src="/images/ui/logo-quorma.webp" srcSet="/images/ui/logo-quorma-320.webp 320w, /images/ui/logo-quorma.webp 640w" sizes="150px" alt="" width={640} height={179} />
          <h2 id="auth-titolo">{signup ? tx('Crea il tuo account') : tx('Bentornato')}</h2>

          <nav className="l-schede" aria-label={tx('Accesso o registrazione')}>
            <Link to="/accedi" replace preventScrollReset className="l-scheda" aria-current={signup ? undefined : 'page'}>{tx('Accedi')}</Link>
            <Link to="/registrati" replace preventScrollReset className="l-scheda" aria-current={signup ? 'page' : undefined}>{tx('Registrati')}</Link>
          </nav>

          {DEMO_AUTH && (
            <p className="l-campo__hint" role="note">
              {tx('Modalità demo attiva: va bene qualsiasi nome e password, il backend non viene chiamato.')}
            </p>
          )}

          <form className="l-form" noValidate onSubmit={onSubmit}>
            <Field
              label={tx('Nome del giocatore')}
              name="username"
              value={username}
              onChange={edit('username', setUsername)}
              error={errors.username}
              autoComplete="username"
              autoFocus
              hint={signup ? USERNAME_HINT : undefined}
              limits={signup ? [USERNAME_MIN, USERNAME_MAX] : undefined}
            />
            {signup && (
              <Field label="Email" name="email" type="email" value={email} onChange={edit('email', setEmail)} error={errors.email} autoComplete="email" limits={[0, EMAIL_MAX]} />
            )}
            <Field
              label="Password"
              name="password"
              type="password"
              value={password}
              onChange={edit('password', setPassword)}
              error={errors.password}
              autoComplete={signup ? 'new-password' : 'current-password'}
              hint={signup ? PASSWORD_HINT : undefined}
              limits={signup ? [PASSWORD_MIN, PASSWORD_MAX] : undefined}
            />

            <label className="l-spunta">
              <input type="checkbox" name="remember" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
              {tx('Ricordami su questo dispositivo')}
            </label>

            {signup && (
              <div>
                <label className="l-spunta">
                  <input
                    type="checkbox"
                    name="terms"
                    checked={terms}
                    onChange={(e) => {
                      setTerms(e.target.checked)
                      if (errors.terms) setErrors((prev) => ({ ...prev, terms: undefined }))
                    }}
                    required
                    aria-invalid={errors.terms ? true : undefined}
                    aria-describedby={errors.terms ? 'terms-err' : undefined}
                  />
                  {/* le pagine si aprono in un'altra scheda: il modulo resta com'è */}
                  <span>
                    {tx('Accetto i')}{' '}
                    <a href="/termini" target="_blank" rel="noopener">{tx('Termini')}</a>{' '}
                    {tx('e l\'')}<a href="/privacy" target="_blank" rel="noopener">{tx('informativa sulla privacy')}</a>.
                  </span>
                </label>
                {errors.terms && <p id="terms-err" className="l-errore" style={{ marginTop: 6 }}>{errors.terms}</p>}
              </div>
            )}

            {serverError && <p className="l-errore l-errore--box" role="alert">{serverError}</p>}

            <button type="submit" className="q-btn q-btn--argento" disabled={sending}>
              <span className="q-btn__in">
                {sending ? tx('Attendi…') : signup ? tx('Crea account ed entra') : tx('Accedi ed entra')}
              </span>
            </button>
          </form>

          <p className="l-cambia">
            {signup ? tx('Hai già un account? ') : tx('Non hai un account? ')}
            <Link to={signup ? '/accedi' : '/registrati'} replace preventScrollReset>
              {signup ? tx('Accedi') : tx('Registrati')}
            </Link>
          </p>
        </div>
        <span className="q-borchia q-borchia--n" />
      </div>
    </dialog>
  )
}

type FieldProps = {
  label: string
  name: string
  value: string
  onChange: (v: string) => void
  error?: string
  hint?: string
  type?: string
  autoComplete?: string
  autoFocus?: boolean
  /** lunghezza minima e massima, le stesse del backend */
  limits?: [number, number]
}

// Un campo del modulo con etichetta, suggerimento ed eventuale errore collegati all'input.
// required e le lunghezze sono anche sull'input: il modulo valida in JavaScript (noValidate, per avere i messaggi del
// backend), ma così i vincoli li leggono anche le tecnologie assistive e il browser.
function Field({ label, name, value, onChange, error, hint, type = 'text', autoComplete, autoFocus, limits }: FieldProps) {
  const msgId = `${name}-msg`
  return (
    <label className="l-campo">
      <span>{label}</span>
      <input
        className="l-input"
        name={name}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        required
        minLength={limits?.[0] || undefined}
        maxLength={limits?.[1]}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? msgId : undefined}
      />
      {(error || hint) && (
        <span id={msgId} className={error ? 'l-errore' : 'l-campo__hint'}>{error ?? hint}</span>
      )}
    </label>
  )
}
