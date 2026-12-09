import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAction, type PageProps } from '../../hooks/useBackoffice'
import { createAdmin, listAdmins, resetAdminPassword, type AdminUser } from '../../lib/admin'
import { changeAdminPassword, getAdminSession } from '../../lib/adminAuth'
import { ApiError, translate } from '../../lib/api'
import { tx } from '../../lib/i18n'
import { Btn, ErrorBox, Field, Head, Panel } from './parts'

// Gli account amministratore. Il primo lo crea il backend all'avvio (QUORMA_ADMIN_* nel suo .env), gli altri si
// creano qui. Una password dimenticata la reimposta un altro amministratore; la propria si cambia sotto.
//   GET  /admin/users?role=ADMIN           l'elenco
//   POST /admin/admins                     nuovo amministratore {username, email, password, reason}
//   PUT  /admin/admins/{id}/password       nuova password per un altro amministratore {password, reason}
//   PUT  /me/password                      la propria: il backend risponde con un token nuovo
const PASSWORD_MIN = 8
const PASSWORD_MAX = 72

/** Gli errori di campo del backend, già tradotti. */
const fieldsOf = (err: unknown): Record<string, string> =>
  err instanceof ApiError ? Object.fromEntries(Object.entries(err.fieldErrors).map(([k, f]) => [k, translate(f.code, f.params)])) : {}

const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString() : '—')

/** Backoffice, gli amministratori: elenco, nuovo account e nuova password per un altro amministratore. */
export default function AdminsPage({ notify }: PageProps) {
  const [admins, setAdmins] = useState<AdminUser[] | null>(null)
  const list = useAction()
  const load = useCallback(() => list.run(async () => setAdmins(await listAdmins())), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    void load()
  }, [load])
  const me = getAdminSession()?.username

  return (
    <>
      <Head title={tx('Amministratori')} lead={tx('Chi può usare il backoffice. Ogni modifica vale subito e resta nel registro con il motivo.')} />
      <Panel title={tx('Elenco')}>
        {list.error && (
          <ErrorBox error={list.error}>
            <Btn onClick={() => void load()}>{tx('Riprova')}</Btn>
          </ErrorBox>
        )}
        {!admins ? (
          !list.error && <p className="bo-vuoto" role="status">{tx('Caricamento…')}</p>
        ) : (
          <ul className="bo-elenco">
            {admins.map((a) => (
              <AdminRow key={a.id} admin={a} mine={a.username === me} notify={notify} />
            ))}
          </ul>
        )}
      </Panel>
      <NewAdmin
        onCreated={(a) => {
          setAdmins((l) => (l ? [...l, a] : [a]))
          notify(tx('Amministratore {0} creato.', a.username))
        }}
      />
      <OwnPassword notify={notify} />
    </>
  )
}

function AdminRow({ admin, mine, notify }: { admin: AdminUser; mine: boolean; notify: (m: string) => void }) {
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [reason, setReason] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})
  const { busy, error, run, setError } = useAction()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setFields({})
    const ok = await run(async () => {
      try {
        await resetAdminPassword(admin.id, password, reason.trim())
      } catch (err) {
        setFields(fieldsOf(err))
        throw err
      }
    })
    if (ok) {
      setOpen(false)
      setPassword('')
      setReason('')
      notify(tx('Nuova password impostata per {0}.', admin.username))
    }
  }

  return (
    <li>
      <b>{admin.username}</b>
      <span>{admin.email}</span>
      <span className="bo-campo__hint">{tx('Ultimo accesso: {0}', when(admin.lastLoginAt))}</span>
      {admin.disabledAt && <span className="bo-campo__hint">{tx('Disattivato')}</span>}
      {mine ? (
        <span className="bo-campo__hint">{tx('Sei tu')}</span>
      ) : (
        !open && <Btn onClick={() => setOpen(true)}>{tx('Nuova password')}</Btn>
      )}
      {open && (
        <form className="bo-modulo" style={{ flexBasis: '100%' }} onSubmit={(e) => void submit(e)}>
          <Field label={tx('Nuova password')} hint={tx('Da {0} a {1} caratteri. Comunicala tu all’interessato.', PASSWORD_MIN, PASSWORD_MAX)} error={fields.password}>
            {(a) => <input {...a} className="bo-input" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} required value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          <Field label={tx('Motivo')} error={fields.reason}>
            {(a) => <input {...a} className="bo-input" minLength={3} maxLength={200} required value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
          <ErrorBox error={error} />
          <div className="bo-azioni">
            <Btn main type="submit" disabled={busy}>{tx('Imposta la password')}</Btn>
            <Btn
              onClick={() => {
                setOpen(false)
                setError(null)
                setFields({})
              }}
            >
              {tx('Annulla')}
            </Btn>
          </div>
        </form>
      )}
    </li>
  )
}

function NewAdmin({ onCreated }: { onCreated: (a: AdminUser) => void }) {
  const empty = { username: '', email: '', password: '', reason: '' }
  const [f, setF] = useState(empty)
  const [fields, setFields] = useState<Record<string, string>>({})
  const { busy, error, run } = useAction()
  const set = (k: keyof typeof empty, v: string) => setF((x) => ({ ...x, [k]: v }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setFields({})
    let created: AdminUser | null = null
    const ok = await run(async () => {
      try {
        created = await createAdmin({ username: f.username.trim(), email: f.email.trim(), password: f.password, reason: f.reason.trim() })
      } catch (err) {
        setFields(fieldsOf(err))
        throw err
      }
    })
    if (ok && created) {
      setF(empty)
      onCreated(created)
    }
  }

  return (
    <Panel title={tx('Nuovo amministratore')}>
      <form className="bo-modulo" onSubmit={(e) => void submit(e)}>
        <Field label={tx('Nome utente')} hint={tx('Da 3 a 32 caratteri: lettere, numeri, punto, trattino e trattino basso.')} error={fields.username}>
          {(a) => <input {...a} className="bo-input" autoComplete="off" pattern="[A-Za-z0-9_.\-]{3,32}" required value={f.username} onChange={(e) => set('username', e.target.value)} />}
        </Field>
        <Field label={tx('Email')} error={fields.email}>
          {(a) => <input {...a} className="bo-input" type="email" autoComplete="off" maxLength={254} required value={f.email} onChange={(e) => set('email', e.target.value)} />}
        </Field>
        <Field label={tx('Password')} hint={tx('Da {0} a {1} caratteri. Comunicala tu all’interessato.', PASSWORD_MIN, PASSWORD_MAX)} error={fields.password}>
          {(a) => <input {...a} className="bo-input" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} required value={f.password} onChange={(e) => set('password', e.target.value)} />}
        </Field>
        <Field label={tx('Motivo')} hint={tx('Resta nel registro delle azioni degli amministratori.')} error={fields.reason}>
          {(a) => <input {...a} className="bo-input" minLength={3} maxLength={200} required value={f.reason} onChange={(e) => set('reason', e.target.value)} />}
        </Field>
        <ErrorBox error={error} />
        <div className="bo-azioni">
          <Btn main type="submit" disabled={busy}>{tx('Crea l’amministratore')}</Btn>
        </div>
      </form>
    </Panel>
  )
}

function OwnPassword({ notify }: { notify: (m: string) => void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [fields, setFields] = useState<Record<string, string>>({})
  const { busy, error, run } = useAction()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setFields({})
    const ok = await run(async () => {
      try {
        await changeAdminPassword(current, next)
      } catch (err) {
        setFields(fieldsOf(err))
        throw err
      }
    })
    if (ok) {
      setCurrent('')
      setNext('')
      notify(tx('Password cambiata.'))
    }
  }

  return (
    <Panel title={tx('La tua password')}>
      <form className="bo-modulo" onSubmit={(e) => void submit(e)}>
        <Field label={tx('Password attuale')} error={fields.currentPassword}>
          {(a) => <input {...a} className="bo-input" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />}
        </Field>
        <Field label={tx('Nuova password')} hint={tx('Da {0} a {1} caratteri.', PASSWORD_MIN, PASSWORD_MAX)} error={fields.newPassword}>
          {(a) => <input {...a} className="bo-input" type="password" autoComplete="new-password" minLength={PASSWORD_MIN} maxLength={PASSWORD_MAX} required value={next} onChange={(e) => setNext(e.target.value)} />}
        </Field>
        <ErrorBox error={error} />
        <div className="bo-azioni">
          <Btn main type="submit" disabled={busy}>{tx('Cambia la password')}</Btn>
        </div>
      </form>
    </Panel>
  )
}
