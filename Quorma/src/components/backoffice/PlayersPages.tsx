import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { ACTION_NAMES, LEDGER_NAMES, ROLE_NAMES } from '../../data/backoffice'
import { useAction, type PageProps } from '../../hooks/useBackoffice'
import { adjustCredits, getLedger, getUser, listAudit, listUsers, setUserStatus, type Role, type UserDetail } from '../../lib/adminOps'
import { tx } from '../../lib/i18n'
import { Kpis, LoadState, Pager, Status, dateTime, num, signed, useLoad } from './dash'
import { Btn, Confirm, ErrorBox, Field, Head, Panel } from './parts'

// Giocatori: l'elenco degli account (anche gli admin, filtrabili) e la scheda di uno, dove si danno o tolgono Schegge
// e si disattiva l'account. Ogni modifica vale subito e resta nel registro con il motivo.
const SIZE = 25

/** Backoffice, i giocatori: ricerca per nome, ruolo e stato. */
export function PlayersPage() {
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [role, setRole] = useState<Role | ''>('PLAYER')
  const [disabled, setDisabled] = useState<'' | 'true' | 'false'>('')
  const [page, setPage] = useState(0)
  const list = useLoad(() => listUsers({ q: query, role, disabled, page, size: SIZE }), [query, role, disabled, page])

  const search = (e: FormEvent) => {
    e.preventDefault()
    setPage(0)
    setQuery(q.trim())
  }

  return (
    <>
      <Head title={tx('Giocatori')} lead={tx('Gli account del gioco. Apri un giocatore per le sue Schegge, i movimenti e la disattivazione.')} />
      <Panel>
        <form className="bo-filtri bo-filtri--barra" role="search" onSubmit={search}>
          <Field label={tx('Cerca')} hint={tx('Nome o email')}>
            {(a) => <input {...a} className="bo-input" type="search" value={q} onChange={(e) => setQ(e.target.value)} />}
          </Field>
          <Field label={tx('Ruolo')}>
            {(a) => (
              <select {...a} className="bo-input" value={role} onChange={(e) => (setPage(0), setRole(e.target.value as Role | ''))}>
                <option value="">{tx('Tutti')}</option>
                <option value="PLAYER">{ROLE_NAMES.PLAYER}</option>
                <option value="ADMIN">{ROLE_NAMES.ADMIN}</option>
              </select>
            )}
          </Field>
          <Field label={tx('Stato')}>
            {(a) => (
              <select {...a} className="bo-input" value={disabled} onChange={(e) => (setPage(0), setDisabled(e.target.value as '' | 'true' | 'false'))}>
                <option value="">{tx('Tutti')}</option>
                <option value="false">{tx('Attivi')}</option>
                <option value="true">{tx('Disattivati')}</option>
              </select>
            )}
          </Field>
          <div className="bo-filtri__invio">
            <Btn type="submit">{tx('Cerca')}</Btn>
          </div>
        </form>
        <LoadState error={list.error} loading={list.loading} empty={!list.data} onRetry={() => void list.reload()} />
        {list.data &&
          (list.data.items.length === 0 ? (
            <p className="bo-vuoto">{tx('Nessun account trovato.')}</p>
          ) : (
            <>
              <div className="bo-scorri">
                <table className="bo-tabella">
                  <thead>
                    <tr>
                      <th scope="col">{tx('Nome')}</th>
                      <th scope="col">{tx('Email')}</th>
                      <th scope="col">{tx('Ruolo')}</th>
                      <th scope="col" className="bo-num">{tx('Schegge')}</th>
                      <th scope="col">{tx('Registrato')}</th>
                      <th scope="col">{tx('Ultimo accesso')}</th>
                      <th scope="col">{tx('Stato')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.items.map((u) => (
                      <tr key={u.id}>
                        <th scope="row"><Link to={`/backoffice/giocatori/${u.id}`}>{u.username}</Link></th>
                        <td>{u.email}</td>
                        <td>{ROLE_NAMES[u.role] ?? u.role}</td>
                        <td className="bo-num">{num(u.credits)}</td>
                        <td>{dateTime(u.createdAt)}</td>
                        <td>{dateTime(u.lastLoginAt)}</td>
                        <td>{u.disabledAt ? <Status tone="off">{tx('Disattivato')}</Status> : <Status tone="ok">{tx('Attivo')}</Status>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager page={page} size={SIZE} total={list.data.total} onPage={setPage} />
            </>
          ))}
      </Panel>
    </>
  )
}

/** Backoffice, un giocatore: dati, conteggi, Schegge (con i movimenti), disattivazione. */
export function PlayerPage({ id, notify }: PageProps & { id: string }) {
  const user = useLoad(() => getUser(id), [id])
  const [ledgerPage, setLedgerPage] = useState(0)
  const ledger = useLoad(() => getLedger(id, ledgerPage, 20), [id, ledgerPage])
  const audit = useLoad(() => listAudit(id, 0, 20), [id])
  const u = user.data

  const changed = (next: UserDetail, message: string) => {
    user.setData(next)
    void ledger.reload()
    void audit.reload()
    notify(message)
  }

  return (
    <>
      <Link className="bo-link bo-indietro" to="/backoffice/giocatori">{tx('← Giocatori')}</Link>
      <LoadState error={user.error} loading={user.loading} empty={!u} onRetry={() => void user.reload()} />
      {u && (
        <>
          <Head title={u.username} lead={`${u.email} · ${ROLE_NAMES[u.role] ?? u.role}`}>
            {u.disabledAt ? <Status tone="off">{tx('Disattivato dal {0}', dateTime(u.disabledAt))}</Status> : <Status tone="ok">{tx('Attivo')}</Status>}
          </Head>
          <Kpis
            label={tx('Numeri del giocatore')}
            items={[
              { label: tx('Schegge'), value: num(u.credits) },
              { label: tx('Carte'), value: num(u.cards) },
              { label: tx('Mazzi'), value: num(u.decks) },
              { label: tx('Pacchetti comprati'), value: num(u.packsBought) },
              { label: tx('Serie giocate'), value: num(u.seriesPlayed) },
              { label: tx('Scambi'), value: num(u.tradesProposed + u.tradesReceived), sub: tx('{0} proposti · {1} ricevuti', u.tradesProposed, u.tradesReceived) },
            ]}
          />
          <p className="bo-campo__hint">{tx('Registrato il {0} · ultimo accesso {1}', dateTime(u.createdAt), dateTime(u.lastLoginAt))}</p>
          <div className="bo-dash">
            {u.role === 'PLAYER' && <Credits user={u} onDone={changed} />}
            <AccountStatus user={u} onDone={changed} />
          </div>
          <Panel title={tx('Movimenti delle Schegge')}>
            <LoadState error={ledger.error} loading={ledger.loading} empty={!ledger.data} onRetry={() => void ledger.reload()} />
            {ledger.data &&
              (ledger.data.items.length === 0 ? (
                <p className="bo-vuoto">{tx('Nessun movimento.')}</p>
              ) : (
                <>
                  <div className="bo-scorri">
                    <table className="bo-tabella">
                      <thead>
                        <tr>
                          <th scope="col">{tx('Quando')}</th>
                          <th scope="col">{tx('Movimento')}</th>
                          <th scope="col" className="bo-num">{tx('Schegge')}</th>
                          <th scope="col" className="bo-num">{tx('Saldo dopo')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledger.data.items.map((m) => (
                          <tr key={m.id}>
                            <td>{dateTime(m.createdAt)}</td>
                            <td>{LEDGER_NAMES[m.type] ?? m.type}</td>
                            <td className={`bo-num ${m.amount < 0 ? 'bo-meno' : 'bo-piu'}`}>{signed(m.amount)}</td>
                            <td className="bo-num">{num(m.balanceAfter)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pager page={ledgerPage} size={20} total={ledger.data.total} onPage={setLedgerPage} />
                </>
              ))}
          </Panel>
          <Panel title={tx('Registro delle azioni su questo account')}>
            <LoadState error={audit.error} loading={audit.loading} empty={!audit.data} onRetry={() => void audit.reload()} />
            {audit.data && <AuditList items={audit.data.items} />}
          </Panel>
        </>
      )}
    </>
  )
}

/** Le azioni degli admin, dalla più recente. */
export function AuditList({ items, showTarget = false }: { items: { id: string; action: string; adminUsername: string; targetUsername: string; targetUserId: string; amount: number | null; reason: string; createdAt: string }[]; showTarget?: boolean }) {
  if (items.length === 0) return <p className="bo-vuoto">{tx('Nessuna azione registrata.')}</p>
  return (
    <div className="bo-scorri">
      <table className="bo-tabella">
        <thead>
          <tr>
            <th scope="col">{tx('Quando')}</th>
            <th scope="col">{tx('Azione')}</th>
            {showTarget && <th scope="col">{tx('Account')}</th>}
            <th scope="col" className="bo-num">{tx('Schegge')}</th>
            <th scope="col">{tx('Motivo')}</th>
            <th scope="col">{tx('Admin')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr key={a.id}>
              <td>{dateTime(a.createdAt)}</td>
              <td>{ACTION_NAMES[a.action] ?? a.action}</td>
              {showTarget && <td><Link to={`/backoffice/giocatori/${a.targetUserId}`}>{a.targetUsername}</Link></td>}
              <td className="bo-num">{a.amount === null ? '—' : signed(a.amount)}</td>
              <td className="bo-testo-lungo">{a.reason}</td>
              <td>{a.adminUsername}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Credits({ user, onDone }: { user: UserDetail; onDone: (u: UserDetail, m: string) => void }) {
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const { busy, error, run } = useAction()
  const value = Number(amount)
  const valid = Number.isInteger(value) && value !== 0 && reason.trim().length >= 3
  const after = user.credits + (Number.isInteger(value) ? value : 0)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    let next: UserDetail | null = null
    if (await run(async () => (next = await adjustCredits(user.id, value, reason.trim())))) {
      setAmount('')
      setReason('')
      onDone(next!, tx('Schegge di {0}: {1}.', user.username, signed(value)))
    }
  }

  return (
    <Panel title={tx('Schegge')} when="now">
      <form className="bo-modulo" onSubmit={(e) => void submit(e)}>
        <Field label={tx('Quantità')} hint={tx('Positiva per darne, negativa per toglierne. Saldo dopo: {0}', num(after))}>
          {(a) => <input {...a} className="bo-input" type="number" step={1} required value={amount} onChange={(e) => setAmount(e.target.value)} />}
        </Field>
        <Field label={tx('Motivo')} hint={tx('Da 3 a 200 caratteri: resta nel registro.')}>
          {(a) => <input {...a} className="bo-input" minLength={3} maxLength={200} required value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <ErrorBox error={error} />
        <div className="bo-azioni">
          <Btn main type="submit" disabled={busy || !valid || after < 0}>{tx('Applica')}</Btn>
        </div>
      </form>
    </Panel>
  )
}

function AccountStatus({ user, onDone }: { user: UserDetail; onDone: (u: UserDetail, m: string) => void }) {
  const [reason, setReason] = useState('')
  const [asking, setAsking] = useState(false)
  const { busy, error, run } = useAction()
  const disable = !user.disabledAt

  const apply = async () => {
    setAsking(false)
    let next: UserDetail | null = null
    if (await run(async () => (next = await setUserStatus(user.id, disable, reason.trim())))) {
      setReason('')
      onDone(next!, disable ? tx('Account di {0} disattivato.', user.username) : tx('Account di {0} riattivato.', user.username))
    }
  }

  return (
    <Panel title={disable ? tx('Disattiva l’account') : tx('Riattiva l’account')} when="now">
      <p className="bo-campo__hint">
        {disable ? tx('Il giocatore non potrà più accedere finché non lo riattivi. Partite, carte e Schegge restano.') : tx('Il giocatore potrà di nuovo accedere.')}
      </p>
      <form
        className="bo-modulo"
        onSubmit={(e) => {
          e.preventDefault()
          setAsking(true)
        }}
      >
        <Field label={tx('Motivo')} hint={tx('Da 3 a 200 caratteri: resta nel registro.')}>
          {(a) => <input {...a} className="bo-input" minLength={3} maxLength={200} required value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <ErrorBox error={error} />
        <div className="bo-azioni">
          <Btn type="submit" disabled={busy || reason.trim().length < 3}>{disable ? tx('Disattiva') : tx('Riattiva')}</Btn>
        </div>
      </form>
      {asking && (
        <Confirm
          title={disable ? tx('Disattivare {0}?', user.username) : tx('Riattivare {0}?', user.username)}
          text={tx('Motivo: {0}', reason.trim())}
          confirm={disable ? tx('Disattiva') : tx('Riattiva')}
          onConfirm={() => void apply()}
          onCancel={() => setAsking(false)}
        />
      )}
    </Panel>
  )
}
