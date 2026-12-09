import { useId, useState, type FormEvent } from 'react'
import { changeEmail, changePassword } from '../../lib/account'
import { ApiError, translate } from '../../lib/api'
import { isDemoSession, validateEmail, validateNewPassword } from '../../lib/auth'
import { tx } from '../../lib/i18n'
import { profileEmail, useProfileVersion } from '../../lib/profile'
import SettingRow from './SettingRow'

type FieldProps = { label: string; type: 'email' | 'password'; value: string; onChange: (v: string) => void; error?: string; autoComplete: string; autoFocus?: boolean }

function Field({ label, type, value, onChange, error, autoComplete, autoFocus }: FieldProps) {
  const id = useId()
  return (
    <div className="pf-campo">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type={type}
        value={value}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        aria-invalid={!!error}
        aria-describedby={error ? `${id}-e` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && <small id={`${id}-e`} className="pf-campo__errore">{error}</small>}
    </div>
  )
}

/** L'errore del backend su un campo, se c'è; altrimenti il messaggio generale (già tradotto). */
function errorsOf(err: unknown): { fields: Record<string, string>; message: string } {
  if (!(err instanceof ApiError)) return { fields: {}, message: tx('Non è stato possibile salvare.') }
  const fields = Object.fromEntries(Object.entries(err.fieldErrors).map(([k, f]) => [k, translate(f.code, f.params)]))
  if (err.code === 'auth.current_password_wrong') fields.currentPassword = err.message
  if (err.code === 'auth.email_taken') fields.email = err.message
  return { fields, message: Object.keys(fields).length ? '' : err.message }
}

type Open = 'email' | 'password' | null

/** Le righe Email e Password della scheda Impostazioni: "Cambia" apre un piccolo modulo sotto la riga. */
export default function AccountRows() {
  useProfileVersion() // l'email arriva con il profilo
  const [open, setOpen] = useState<Open>(null)
  const [done, setDone] = useState('')
  const demo = isDemoSession()
  const email = profileEmail()

  const toggle = (which: Exclude<Open, null>) => {
    setOpen((o) => (o === which ? null : which))
    setDone('')
  }
  const finish = (message: string) => {
    setOpen(null)
    setDone(message)
  }

  return (
    <>
      <SettingRow label="Email" hint={demo ? tx('Non disponibile in modalità demo') : (email ?? undefined)}>
        <button type="button" className="pf-text-btn" disabled={demo} aria-expanded={open === 'email'} onClick={() => toggle('email')}>
          {open === 'email' ? tx('Annulla') : tx('Cambia')}
        </button>
      </SettingRow>
      {open === 'email' && <EmailForm current={email} onDone={() => finish(tx('Email cambiata.'))} />}

      <SettingRow label="Password" hint={demo ? tx('Non disponibile in modalità demo') : undefined}>
        <button type="button" className="pf-text-btn" disabled={demo} aria-expanded={open === 'password'} onClick={() => toggle('password')}>
          {open === 'password' ? tx('Annulla') : tx('Cambia')}
        </button>
      </SettingRow>
      {open === 'password' && <PasswordForm onDone={() => finish(tx('Password cambiata. Sugli altri dispositivi dovrai accedere di nuovo.'))} />}

      {done && <p role="status" className="pf-campo__fatto">{done}</p>}
    </>
  )
}

function EmailForm({ current, onDone }: { current: string | null; onDone: () => void }) {
  const [email, setEmail] = useState(current ?? '')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const found: Record<string, string> = {}
    const emailError = validateEmail(email.trim())
    if (emailError) found.email = emailError
    if (!password) found.currentPassword = translate('validation.required')
    setErrors(found)
    setMessage('')
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      await changeEmail(email, password)
      onDone()
    } catch (err) {
      const { fields, message } = errorsOf(err)
      setErrors(fields)
      setMessage(message)
      setBusy(false)
    }
  }

  return (
    <form className="pf-modulo" onSubmit={(e) => void submit(e)} noValidate>
      <Field label={tx('Nuova email')} type="email" value={email} onChange={setEmail} error={errors.email} autoComplete="email" autoFocus />
      <Field label={tx('Password attuale')} type="password" value={password} onChange={setPassword} error={errors.currentPassword} autoComplete="current-password" />
      {message && <p role="alert" className="pf-campo__errore">{message}</p>}
      <button type="submit" className="q-btn q-btn--argento" disabled={busy} aria-busy={busy}>
        <span className="q-btn__in">{tx('Salva l’email')}</span>
      </button>
    </form>
  )
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const found: Record<string, string> = {}
    if (!current) found.currentPassword = translate('validation.required')
    const nextError = validateNewPassword(next)
    if (nextError) found.newPassword = nextError
    else if (next !== repeat) found.repeat = tx('Le due password non coincidono.')
    setErrors(found)
    setMessage('')
    if (Object.keys(found).length) return
    setBusy(true)
    try {
      await changePassword(current, next)
      onDone()
    } catch (err) {
      const { fields, message } = errorsOf(err)
      setErrors(fields)
      setMessage(message)
      setBusy(false)
    }
  }

  return (
    <form className="pf-modulo" onSubmit={(e) => void submit(e)} noValidate>
      <Field label={tx('Password attuale')} type="password" value={current} onChange={setCurrent} error={errors.currentPassword} autoComplete="current-password" autoFocus />
      <Field label={tx('Nuova password')} type="password" value={next} onChange={setNext} error={errors.newPassword} autoComplete="new-password" />
      <Field label={tx('Ripeti la nuova password')} type="password" value={repeat} onChange={setRepeat} error={errors.repeat} autoComplete="new-password" />
      {message && <p role="alert" className="pf-campo__errore">{message}</p>}
      <button type="submit" className="q-btn q-btn--argento" disabled={busy} aria-busy={busy}>
        <span className="q-btn__in">{tx('Salva la password')}</span>
      </button>
    </form>
  )
}
