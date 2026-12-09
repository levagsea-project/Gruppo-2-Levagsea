import { useState, type FormEvent } from 'react'
import type { Page } from '../../data/navItems'
import { contactTabs } from '../../data/info'
import InfoPage from './InfoPage'
import { InfoLink } from './InfoSections'
import { tx } from '../../lib/i18n'
import { ApiError, GENERIC, request, translate } from '../../lib/api'
import { profileEmail } from '../../lib/profile'

// Colonna a sinistra: dove trovare le risposte prima di scrivere.
function WhereToLook({ onNavigate }: { onNavigate: (page: Page) => void }) {
  return (
    <div className="info-list">
      <span className="info-list-title">{tx('Dove trovare risposte')}</span>
      <p className="info-hint">
        {tx('Consulta le')}{' '}<InfoLink label="FAQ" page="faq" onNavigate={onNavigate} />{' '}{tx('e le')}{' '}
        <InfoLink label={tx('Regole')} page="regole" onNavigate={onNavigate} />.
      </p>
    </div>
  )
}

// POST /contact, pubblico: il messaggio resta sul server e un amministratore risponde a mano all'email indicata (il sito
// non manda posta). Un indirizzo può mandare 3 messaggi l'ora: oltre, 429 contact.rate_limited.
const TOPICS = ['ACCOUNT', 'PAYMENTS', 'PROBLEM', 'OTHER'] as const // nello stesso ordine di contactTabs
const MESSAGE_MIN = 10
const MESSAGE_MAX = 4000
const SUBJECT_MAX = 120

type Fields = Partial<Record<'topic' | 'email' | 'subject' | 'message', string>>

/** La pagina Contatti: argomento, email, oggetto e messaggio, inviati al backend. */
export default function ContactsPage({ onNavigate }: { onNavigate: (page: Page) => void }) {
  const [topic, setTopic] = useState<(typeof TOPICS)[number] | null>(null)
  const [email, setEmail] = useState(() => profileEmail() ?? '')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [errors, setErrors] = useState<Fields>({})
  const [serverError, setServerError] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)

  const check = (): Fields => {
    const found: Fields = {}
    if (!topic) found.topic = tx('Scegli un argomento.')
    if (!email.trim()) found.email = translate('validation.required')
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) found.email = translate('validation.email.invalid')
    if (subject.trim().length > SUBJECT_MAX) found.subject = translate('validation.subject.max_length', { max: SUBJECT_MAX })
    const n = message.trim().length
    if (n < MESSAGE_MIN || n > MESSAGE_MAX) found.message = translate('validation.message.size', { min: MESSAGE_MIN, max: MESSAGE_MAX })
    return found
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const found = check()
    setErrors(found)
    setServerError('')
    if (Object.keys(found).length > 0) return
    setSending(true)
    try {
      await request('POST', '/contact', { body: { topic, email: email.trim(), subject: subject.trim() || undefined, message: message.trim() } })
      setSent(true)
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, f]) => [k, translate(f.code, f.params)])))
        setServerError(Object.keys(err.fieldErrors).length ? '' : err.message)
      } else setServerError(GENERIC)
    } finally {
      setSending(false)
    }
  }

  const again = () => {
    setSent(false)
    setTopic(null)
    setSubject('')
    setMessage('')
  }

  const err = (name: keyof Fields) => (errors[name] ? { 'aria-invalid': true as const, 'aria-describedby': `contatti-${name}-errore` } : {})
  const errorText = (name: keyof Fields) => errors[name] && <span id={`contatti-${name}-errore`} className="info-errore">{errors[name]}</span>

  return (
    <InfoPage page="contatti" title={tx('CONTATTI')} subtitle={tx('ASSISTENZA')} sideTop={<WhereToLook onNavigate={onNavigate} />} onNavigate={onNavigate}>
      {sent ? (
        <div className="info-modulo" role="status">
          <p className="info-avviso">
            <b>{tx('Messaggio inviato.')}</b>{' '}{tx('Ti risponderemo a {0}.', email.trim())}
          </p>
          <div className="info-invia">
            <button type="button" className="q-btn q-btn--acciaio" onClick={again}>
              <span className="q-btn__in">{tx('Scrivi un altro messaggio')}</span>
            </button>
          </div>
        </div>
      ) : (
        <form className="info-modulo" noValidate onSubmit={(e) => void submit(e)}>
          <fieldset className="info-form" disabled={sending}>
            <fieldset className="info-campo" {...(errors.topic && { 'aria-describedby': 'contatti-topic-errore' })}>
              <legend className="info-etichetta">{tx('Argomento')}</legend>
              <div className="info-chips">
                {contactTabs.map((t, i) => (
                  <button key={t} type="button" className="info-chip" aria-pressed={topic === TOPICS[i]} onClick={() => setTopic(TOPICS[i])}>{t}</button>
                ))}
              </div>
              {errorText('topic')}
            </fieldset>

            <label className="info-campo">
              <span className="info-etichetta">Email</span>
              <input className="info-input" type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} {...err('email')} />
              {errorText('email')}
            </label>

            <label className="info-campo">
              <span className="info-etichetta">{tx('Oggetto')}{' '}<small>{tx('(facoltativo)')}</small></span>
              <input className="info-input" type="text" maxLength={SUBJECT_MAX} value={subject} onChange={(e) => setSubject(e.target.value)} {...err('subject')} />
              {errorText('subject')}
            </label>

            <label className="info-campo">
              <span className="info-etichetta">{tx('Messaggio')}</span>
              <textarea className="info-input" maxLength={MESSAGE_MAX} value={message} onChange={(e) => setMessage(e.target.value)} {...err('message')} />
              {errorText('message')}
            </label>

            {serverError && <p className="info-errore" role="alert">{serverError}</p>}

            <div className="info-invia">
              <button type="submit" className="q-btn q-btn--argento">
                <span className="q-btn__in">{sending ? tx('Invio…') : tx('Invia')}</span>
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </InfoPage>
  )
}
