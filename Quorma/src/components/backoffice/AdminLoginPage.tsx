import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { enBackoffice } from '../../data/enBackoffice'
import { loginAdmin } from '../../lib/adminAuth'
import { formErrors, validateLogin, type FieldErrors } from '../../lib/auth'
import { LANGS, addTranslations, setLang, tx, useLang } from '../../lib/i18n'
import { Btn, Field } from './parts'
import '../../styles/landing/quorma-ds.css'
import '../../styles/cattedrale.css'
import '../../styles/backoffice.css'

addTranslations(enBackoffice)

/** Accesso al backoffice: solo nome e password, senza registrazione e senza "Ricordami". */
export default function AdminLoginPage() {
  const lang = useLang()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (sending) return
    const found = validateLogin({ username, password })
    setErrors(found)
    setMessage('')
    if (Object.keys(found).length > 0) return
    setSending(true)
    try {
      await loginAdmin({ username, password })
      navigate('/backoffice', { replace: true })
    } catch (err) {
      const { fields, message: general } = formErrors(err)
      setErrors(fields)
      setMessage(general)
      setPassword('')
      setSending(false)
    }
  }

  return (
    <main className="bo-accesso">
      <form className="bo-pannello" noValidate onSubmit={(e) => void onSubmit(e)}>
        <img src="/images/ui/logo-quorma.webp" alt="QUORMA" width={640} height={179} />
        <h1>{tx('Accesso al backoffice')}</h1>
        {params.has('scaduta') && !message && <p className="bo-nota" role="status">{tx('Sessione scaduta: accedi di nuovo.')}</p>}
        <Field label={tx('Nome utente')} error={errors.username}>
          {(a) => <input {...a} className="bo-input" name="username" autoComplete="username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />}
        </Field>
        <Field label="Password" error={errors.password}>
          {(a) => <input {...a} className="bo-input" name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        {message && <p className="bo-errore" role="alert">{message}</p>}
        <Btn main type="submit" disabled={sending}>{sending ? tx('Attendi…') : tx('Accedi')}</Btn>
      </form>
      <Link className="q-btn q-btn--acciaio bo-accesso__sito" to="/">
        <span className="q-btn__in">{tx('← Torna al sito')}</span>
      </Link>
      <label className="bo-lingua">
        <span>{tx('Lingua')}</span>
        <select className="bo-input" value={lang} onChange={(e) => setLang(e.target.value as typeof lang)}>
          {LANGS.map((l) => (
            <option key={l.id} value={l.id}>{l.label}</option>
          ))}
        </select>
      </label>
    </main>
  )
}
