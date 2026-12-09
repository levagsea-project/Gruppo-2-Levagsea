import { Fragment, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { LEDGER_NAMES, factionName } from '../../data/backoffice'
import { useAction, type PageProps } from '../../hooks/useBackoffice'
import { FACTIONS } from '../../lib/admin'
import {
  createNews,
  deleteContact,
  deleteNews,
  getEconomy,
  getGrowth,
  getRewards,
  getTrade,
  listAudit,
  listContact,
  listMatches,
  listNews,
  listPublications,
  listTrades,
  setContactStatus,
  updateNews,
  type AdminNews,
  type ContactMessage,
  type ContactStatus,
  type NewsText,
  type SeriesKind,
  type TradeDetail,
  type TradeStatus,
} from '../../lib/adminOps'
import { getLang, tx, txAll } from '../../lib/i18n'
import { AuditList } from './PlayersPages'
import { Bars, DayChart, Kpis, LoadState, Pager, PeriodPicker, Status, dateTime, day, isoDaysAgo, num, useLoad, type Period } from './dash'
import { Btn, Confirm, ErrorBox, Field, Head, Panel } from './parts'

const SIZE = 25

// ---------- Statistiche ----------
/** Backoffice, le statistiche: crescita, economia delle Schegge e ricompense nel periodo scelto. */
export function StatsPage() {
  const [period, setPeriod] = useState<Period>({ from: isoDaysAgo(29), to: isoDaysAgo(0) })
  const growth = useLoad(() => getGrowth(period), [period.from, period.to])
  const economy = useLoad(() => getEconomy(period), [period.from, period.to])
  const rewards = useLoad(() => getRewards(period), [period.from, period.to])
  const g = growth.data
  const ec = economy.data
  const rw = rewards.data
  const sum = <T,>(rows: T[] | undefined, f: (r: T) => number) => (rows ?? []).reduce((s, r) => s + f(r), 0)

  return (
    <>
      <Head title={tx('Statistiche')} lead={tx('Crescita, economia delle Schegge e premi nel periodo scelto. I giorni seguono il fuso del backend.')} />
      <div className="bo-filtri-riga">
        <PeriodPicker value={period} onChange={setPeriod} />
      </div>

      <section className="bo-sezione" aria-labelledby="st-crescita">
        <h2 id="st-crescita">{tx('Crescita')}</h2>
        <LoadState error={growth.error} loading={growth.loading} empty={!g} onRetry={() => void growth.reload()} />
        {g && (
          <>
            <Kpis
              label={tx('Crescita')}
              items={[
                { label: tx('Registrazioni'), value: num(sum(g.days, (d) => d.registrations)) },
                { label: tx('Giocatori a fine periodo'), value: num(g.days.at(-1)?.totalPlayers ?? 0) },
                { label: tx('Serie concluse'), value: num(sum(g.days, (d) => d.seriesFinished)) },
              ]}
            />
            <div className="bo-dash">
              <Panel>
                <DayChart title={tx('Registrazioni al giorno')} rows={g.days} series={[{ key: 'registrations', label: tx('Registrazioni'), color: 'petrolio' }]} />
              </Panel>
              <Panel>
                <DayChart title={tx('Giocatori registrati in totale')} kind="line" rows={g.days} series={[{ key: 'totalPlayers', label: tx('Giocatori'), color: 'petrolio' }]} />
              </Panel>
              <Panel>
                <DayChart title={tx('Serie concluse al giorno')} rows={g.days} series={[{ key: 'seriesFinished', label: tx('Serie concluse'), color: 'petrolio' }]} />
              </Panel>
            </div>
          </>
        )}
      </section>

      <section className="bo-sezione" aria-labelledby="st-economia">
        <h2 id="st-economia">{tx('Economia')}</h2>
        <LoadState error={economy.error} loading={economy.loading} empty={!ec} onRetry={() => void economy.reload()} />
        {ec && (
          <>
            <Kpis
              label={tx('Economia')}
              items={[
                { label: tx('Schegge in circolazione'), value: num(ec.creditsInCirculation), sub: tx('Oggi, in tutti i portafogli') },
                { label: tx('Schegge emesse'), value: num(ec.creditsIssued), sub: tx('Nel periodo') },
                { label: tx('Schegge spese'), value: num(ec.creditsSpent), sub: tx('Nel periodo') },
                { label: tx('Pacchetti comprati'), value: num(sum(ec.packs, (p) => p.packs)), sub: tx('Nel periodo') },
              ]}
            />
            <div className="bo-dash">
              <Panel>
                <DayChart
                  title={tx('Schegge emesse e spese al giorno')}
                  rows={ec.days}
                  series={[
                    { key: 'creditsIssued', label: tx('Emesse'), color: 'petrolio' },
                    { key: 'creditsSpent', label: tx('Spese'), color: 'ember' },
                  ]}
                />
              </Panel>
              <Panel>
                <Bars
                  title={tx('Da dove arrivano e dove vanno')}
                  rows={ec.flows.map((f) => ({ label: LEDGER_NAMES[f.type] ?? f.type, value: f.issued + f.spent, sub: tx('{0} movimenti', num(f.movements)) }))}
                />
              </Panel>
              <Panel>
                <Bars title={tx('Pacchetti comprati per tipo')} rows={ec.packs.map((p) => ({ label: p.packType, value: p.packs, sub: tx('{0} Schegge', num(p.creditsSpent)) }))} />
              </Panel>
            </div>
          </>
        )}
      </section>

      <section className="bo-sezione" aria-labelledby="st-premi">
        <h2 id="st-premi">{tx('Premi e ritorno')}</h2>
        <LoadState error={rewards.error} loading={rewards.loading} empty={!rw} onRetry={() => void rewards.reload()} />
        {rw && (
          <>
            <Kpis
              label={tx('Premi')}
              items={[
                { label: tx('Premi delle serie'), value: num(sum(rw.days, (d) => d.seriesRewards)), sub: tx('Schegge') },
                { label: tx('Bonus vittoria'), value: num(sum(rw.days, (d) => d.winBonuses)), sub: tx('Schegge') },
                { label: tx('Bonus di registrazione'), value: num(sum(rw.days, (d) => d.registrationBonuses)), sub: tx('Schegge') },
                { label: tx('Alla seconda serie'), value: `${num(sum(rw.days, (d) => d.playersSecondSeries))} / ${num(sum(rw.days, (d) => d.playersFirstSeries))}`, sub: tx('Giocatori: seconda serie su prima') },
              ]}
            />
            <div className="bo-dash">
              <Panel>
                <DayChart
                  title={tx('Premi pagati al giorno')}
                  rows={rw.days}
                  series={[
                    { key: 'seriesRewards', label: tx('Premi delle serie'), color: 'petrolio' },
                    { key: 'winBonuses', label: tx('Bonus vittoria'), color: 'ember' },
                  ]}
                />
              </Panel>
              <Panel>
                <DayChart
                  title={tx('Prima e seconda serie')}
                  rows={rw.days}
                  series={[
                    { key: 'playersFirstSeries', label: tx('Prima serie'), color: 'petrolio' },
                    { key: 'playersSecondSeries', label: tx('Seconda serie'), color: 'ember' },
                  ]}
                />
              </Panel>
            </div>
            {rw.returnAfterFirstWeek?.some((r) => r.signups > 0) && (
              <Panel title={tx('Ritorno dopo la prima settimana')}>
                <div className="bo-scorri">
                  <table className="bo-tabella">
                    <thead>
                      <tr>
                        <th scope="col">{tx('Registrati il')}</th>
                        <th scope="col" className="bo-num">{tx('Registrazioni')}</th>
                        <th scope="col" className="bo-num">{tx('Tornati')}</th>
                        <th scope="col" className="bo-num">{tx('Finestra chiusa')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rw.returnAfterFirstWeek.filter((r) => r.signups > 0).map((r) => (
                        <tr key={r.day}>
                          <td>{day(r.day, true)}</td>
                          <td className="bo-num">{num(r.signups)}</td>
                          <td className="bo-num">{num(r.returned)}</td>
                          <td className="bo-num">{num(r.windowClosed)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            )}
          </>
        )}
      </section>
    </>
  )
}


// ---------- News ----------
const NEWS_LANGS = ['it', 'en'] as const
type TextForm = { title: string; summary: string; body: string }
type NewsForm = { publishedAt: string; texts: Record<string, TextForm> }
const emptyText = (): TextForm => ({ title: '', summary: '', body: '' })
/** ISO → valore di un <input type="datetime-local"> nell'ora locale. */
const toLocalInput = (iso: string) => {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
const titleOf = (n: AdminNews) => (n.texts[getLang()] ?? n.texts.it ?? Object.values(n.texts)[0])?.title || '—'

/** Backoffice, le news: elenco, scrittura in più lingue, pubblicazione ed eliminazione. */
export function NewsPage({ notify }: PageProps) {
  const [page, setPage] = useState(0)
  const list = useLoad(() => listNews(page, SIZE), [page])
  const [editing, setEditing] = useState<AdminNews | 'new' | null>(null)
  const [removing, setRemoving] = useState<AdminNews | null>(null)
  const del = useAction()

  const remove = async () => {
    const n = removing!
    setRemoving(null)
    if (await del.run(() => deleteNews(n.id))) {
      notify(tx('News eliminata.'))
      void list.reload()
    }
  }

  return (
    <>
      <Head title={tx('News')} lead={tx('Le notizie della home. Con una data futura la news resta nascosta fino a quel momento.')}>
        {!editing && <Btn main onClick={() => setEditing('new')}>{tx('Nuova news')}</Btn>}
      </Head>
      {editing && (
        <NewsEditor
          key={editing === 'new' ? 'new' : editing.id}
          news={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(created) => {
            setEditing(null)
            notify(created ? tx('News creata.') : tx('News salvata.'))
            void list.reload()
          }}
        />
      )}
      <Panel title={tx('Elenco')}>
        <ErrorBox error={del.error} />
        <LoadState error={list.error} loading={list.loading} empty={!list.data} onRetry={() => void list.reload()} />
        {list.data &&
          (list.data.items.length === 0 ? (
            <p className="bo-vuoto">{tx('Nessuna news. Scrivi la prima.')}</p>
          ) : (
            <>
              <div className="bo-scorri">
                <table className="bo-tabella">
                  <thead>
                    <tr>
                      <th scope="col">{tx('Titolo')}</th>
                      <th scope="col">{tx('Pubblicazione')}</th>
                      <th scope="col">{tx('Lingue')}</th>
                      <th scope="col">{tx('Stato')}</th>
                      <th scope="col"><span className="sr-only">{tx('Azioni')}</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.items.map((n) => (
                      <tr key={n.id}>
                        <th scope="row" className="bo-testo-lungo">{titleOf(n)}</th>
                        <td>{dateTime(n.publishedAt)}</td>
                        <td>{Object.keys(n.texts).sort().join(' · ').toUpperCase()}</td>
                        <td>{n.published ? <Status tone="ok">{tx('Pubblicata')}</Status> : <Status tone="info">{tx('Programmata')}</Status>}</td>
                        <td className="bo-azioni-riga">
                          <button type="button" className="bo-link" onClick={() => setEditing(n)}>{tx('Modifica')}</button>
                          <button type="button" className="bo-link bo-link--pericolo" onClick={() => setRemoving(n)}>{tx('Elimina')}</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager page={page} size={SIZE} total={list.data.total} onPage={setPage} />
            </>
          ))}
      </Panel>
      {removing && (
        <Confirm
          title={tx('Eliminare la news?')}
          text={tx('«{0}» sparisce dalla home in tutte le lingue. Non si può annullare.', titleOf(removing))}
          confirm={tx('Elimina')}
          onConfirm={() => void remove()}
          onCancel={() => setRemoving(null)}
        />
      )}
    </>
  )
}

function NewsEditor({ news, onClose, onSaved }: { news: AdminNews | null; onClose: () => void; onSaved: (created: boolean) => void }) {
  const [form, setForm] = useState<NewsForm>(() => ({
    publishedAt: news ? toLocalInput(news.publishedAt) : '',
    texts: Object.fromEntries(NEWS_LANGS.map((l) => [l, { ...emptyText(), ...Object.fromEntries(Object.entries(news?.texts[l] ?? {}).map(([k, v]) => [k, v ?? ''])) }])),
  }))
  const [lang, setLang] = useState<(typeof NEWS_LANGS)[number]>('it')
  const { busy, error, run } = useAction()
  const set = (l: string, k: keyof NewsText, v: string) => setForm((f) => ({ ...f, texts: { ...f.texts, [l]: { ...f.texts[l], [k]: v } } }))
  const t = form.texts[lang]

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    // una lingua senza titolo non si manda; l'italiano serve sempre
    const texts = Object.fromEntries(
      Object.entries(form.texts)
        .filter(([, v]) => v.title.trim())
        .map(([l, v]) => [l, { title: v.title.trim(), summary: v.summary.trim() || null, body: v.body.trim() || null }]),
    )
    const body = { publishedAt: form.publishedAt ? new Date(form.publishedAt).toISOString() : null, texts }
    if (await run(() => (news ? updateNews(news.id, body) : createNews(body)))) onSaved(!news)
  }

  return (
    <Panel title={news ? tx('Modifica la news') : tx('Nuova news')} when="now">
      <form className="bo-modulo" onSubmit={(e) => void submit(e)}>
        <div className="bo-segmenti" role="group" aria-label={tx('Lingua del testo')}>
          {NEWS_LANGS.map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>
              {l === 'it' ? tx('Italiano') : tx('Inglese')}
              {!form.texts[l].title.trim() && <span className="bo-segmenti__nota"> · {tx('vuota')}</span>}
            </button>
          ))}
        </div>
        <Field label={tx('Titolo')} hint={lang === 'it' ? tx('Obbligatorio in italiano.') : tx('Facoltativo: senza titolo questa lingua non si salva.')}>
          {(a) => <input {...a} className="bo-input" required={lang === 'it'} maxLength={200} value={t.title} onChange={(e) => set(lang, 'title', e.target.value)} />}
        </Field>
        <Field label={tx('Sommario')} hint={tx('Una riga per la scheda della home.')}>
          {(a) => <input {...a} className="bo-input" maxLength={500} value={t.summary} onChange={(e) => set(lang, 'summary', e.target.value)} />}
        </Field>
        <Field label={tx('Testo')}>
          {(a) => <textarea {...a} className="bo-input" rows={8} value={t.body} onChange={(e) => set(lang, 'body', e.target.value)} />}
        </Field>
        <Field label={tx('Data di pubblicazione')} hint={tx('Vuota: subito. Nel futuro: la news compare da quel momento.')}>
          {(a) => <input {...a} className="bo-input" type="datetime-local" value={form.publishedAt} onChange={(e) => setForm((f) => ({ ...f, publishedAt: e.target.value }))} />}
        </Field>
        <ErrorBox error={error} />
        <div className="bo-azioni">
          <Btn main type="submit" disabled={busy || !form.texts.it.title.trim()}>{news ? tx('Salva') : tx('Pubblica')}</Btn>
          <Btn onClick={onClose}>{tx('Annulla')}</Btn>
        </div>
      </form>
    </Panel>
  )
}

// ---------- Messaggi di contatto ----------
const TOPIC_NAMES: Record<string, string> = txAll({ ACCOUNT: 'Account', PAYMENTS: 'Pagamenti', PROBLEM: 'Problema', OTHER: 'Altro' })

/** Backoffice, i messaggi del modulo Contatti: da gestire, gestiti, eliminazione. */
export function ContactPage({ notify }: PageProps) {
  const [status, setStatus] = useState<ContactStatus | ''>('NEW')
  const [page, setPage] = useState(0)
  const list = useLoad(() => listContact(status, page, SIZE), [status, page])
  const [open, setOpen] = useState<string | null>(null)
  const [removing, setRemoving] = useState<ContactMessage | null>(null)
  const act = useAction()

  const mark = async (m: ContactMessage, next: ContactStatus) => {
    if (await act.run(() => setContactStatus(m.id, next))) {
      notify(next === 'HANDLED' ? tx('Messaggio segnato come gestito.') : tx('Messaggio riaperto.'))
      void list.reload()
    }
  }
  const remove = async () => {
    const m = removing!
    setRemoving(null)
    if (await act.run(() => deleteContact(m.id))) {
      notify(tx('Messaggio eliminato.'))
      void list.reload()
    }
  }

  return (
    <>
      <Head title={tx('Messaggi')} lead={tx('Quello che arriva dal modulo di contatto. Rispondi per email, poi segna il messaggio come gestito.')} />
      <Panel>
        <div className="bo-segmenti" role="group" aria-label={tx('Stato')}>
          {(
            [
              ['NEW', tx('Da gestire')],
              ['HANDLED', tx('Gestiti')],
              ['', tx('Tutti')],
            ] as const
          ).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={status === v} onClick={() => (setPage(0), setStatus(v))}>{l}</button>
          ))}
        </div>
        <ErrorBox error={act.error} />
        <LoadState error={list.error} loading={list.loading} empty={!list.data} onRetry={() => void list.reload()} />
        {list.data &&
          (list.data.items.length === 0 ? (
            <p className="bo-vuoto">{status === 'NEW' ? tx('Nessun messaggio da gestire.') : tx('Nessun messaggio.')}</p>
          ) : (
            <>
              <ul className="bo-messaggi">
                {list.data.items.map((m) => (
                  <li key={m.id} className={m.status === 'NEW' ? 'is-nuovo' : undefined}>
                    <button type="button" className="bo-messaggi__testa" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
                      <span className="bo-messaggi__oggetto">{m.subject || tx('(senza oggetto)')}</span>
                      <span className="bo-messaggi__meta">
                        {TOPIC_NAMES[m.topic] ?? m.topic} · {m.email} · {dateTime(m.createdAt)}
                      </span>
                      {m.status === 'NEW' ? <Status tone="warn">{tx('Da gestire')}</Status> : <Status tone="ok">{tx('Gestito')}</Status>}
                    </button>
                    {open === m.id && (
                      <div className="bo-messaggi__corpo">
                        <p className="bo-testo-lungo">{m.message}</p>
                        {m.handledAt && <p className="bo-campo__hint">{tx('Gestito il {0}', dateTime(m.handledAt))}</p>}
                        <div className="bo-azioni">
                          <a className="bo-link" href={`mailto:${m.email}?subject=${encodeURIComponent('Re: ' + (m.subject || 'QUORMA'))}`}>{tx('Rispondi per email')}</a>
                          {m.status === 'NEW' ? (
                            <Btn main disabled={act.busy} onClick={() => void mark(m, 'HANDLED')}>{tx('Segna come gestito')}</Btn>
                          ) : (
                            <Btn disabled={act.busy} onClick={() => void mark(m, 'NEW')}>{tx('Riapri')}</Btn>
                          )}
                          <button type="button" className="bo-link bo-link--pericolo" onClick={() => setRemoving(m)}>{tx('Elimina')}</button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <Pager page={page} size={SIZE} total={list.data.total} onPage={setPage} />
            </>
          ))}
      </Panel>
      {removing && (
        <Confirm
          title={tx('Eliminare il messaggio?')}
          text={tx('Il messaggio di {0} sparisce per sempre.', removing.email)}
          confirm={tx('Elimina')}
          onConfirm={() => void remove()}
          onCancel={() => setRemoving(null)}
        />
      )}
    </>
  )
}

// ---------- Scambi e partite ----------
const TRADE_NAMES: Record<TradeStatus, string> = txAll({ PENDING: 'In attesa', ACCEPTED: 'Accettato', REJECTED: 'Rifiutato', CANCELLED: 'Annullato' })
const TRADE_TONES: Record<TradeStatus, 'ok' | 'warn' | 'off' | 'info'> = { PENDING: 'warn', ACCEPTED: 'ok', REJECTED: 'off', CANCELLED: 'off' }
const KIND_NAMES: Record<SeriesKind, string> = txAll({ CHALLENGE: 'Sfida', MATCHMAKING: 'Partita rapida', RANKED: 'Classificata' })
const OUTCOME = (o: string | null, a: string, b: string) => (o === 'A_WIN' ? tx('Vince {0}', a) : o === 'B_WIN' ? tx('Vince {0}', b) : o === 'DRAW' ? tx('Pareggio') : '—')

/**
 * Backoffice, il supporto: scambi o partite di un giocatore, per rispondere a chi chiede aiuto.
 * @param tab la scheda: `scambi` o `partite`
 */
export function SupportPage({ tab }: { tab: 'scambi' | 'partite' }) {
  const [username, setUsername] = useState('')
  const [who, setWho] = useState('')
  return (
    <>
      <Head title={tx('Scambi e partite')} lead={tx('Per rispondere al supporto: cosa è successo, tra chi e quando.')} />
      <nav className="bo-schede" aria-label={tx('Scambi e partite')}>
        <Link to="/backoffice/supporto" aria-current={tab === 'scambi' ? 'page' : undefined}>{tx('Scambi')}</Link>
        <Link to="/backoffice/supporto/partite" aria-current={tab === 'partite' ? 'page' : undefined}>{tx('Partite')}</Link>
      </nav>
      <form
        className="bo-filtri bo-filtri--barra"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          setWho(username.trim())
        }}
      >
        <Field label={tx('Giocatore')} hint={tx('Nome utente esatto')}>
          {(a) => <input {...a} className="bo-input" type="search" value={username} onChange={(e) => setUsername(e.target.value)} />}
        </Field>
        <div className="bo-filtri__invio">
          <Btn type="submit">{tx('Cerca')}</Btn>
        </div>
      </form>
      {tab === 'scambi' ? <TradesList username={who} /> : <MatchesList username={who} />}
    </>
  )
}

function TradesList({ username }: { username: string }) {
  const [status, setStatus] = useState<TradeStatus | ''>('')
  const [page, setPage] = useState(0)
  const list = useLoad(() => listTrades({ status, username, page, size: SIZE }), [status, username, page])
  const [open, setOpen] = useState<string | null>(null)
  return (
    <Panel>
      <div className="bo-segmenti" role="group" aria-label={tx('Stato')}>
        {(['', 'PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={status === s} onClick={() => (setPage(0), setStatus(s))}>{s ? TRADE_NAMES[s] : tx('Tutti')}</button>
        ))}
      </div>
      <LoadState error={list.error} loading={list.loading} empty={!list.data} onRetry={() => void list.reload()} />
      {list.data &&
        (list.data.items.length === 0 ? (
          <p className="bo-vuoto">{tx('Nessuno scambio.')}</p>
        ) : (
          <>
            <div className="bo-scorri">
              <table className="bo-tabella">
                <thead>
                  <tr>
                    <th scope="col">{tx('Proposto il')}</th>
                    <th scope="col">{tx('Proponente')}</th>
                    <th scope="col">{tx('Destinatario')}</th>
                    <th scope="col" className="bo-num">{tx('Offre')}</th>
                    <th scope="col" className="bo-num">{tx('Chiede')}</th>
                    <th scope="col">{tx('Stato')}</th>
                    <th scope="col">{tx('Chiuso il')}</th>
                    <th scope="col"><span className="sr-only">{tx('Dettaglio')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((t) => (
                    <Fragment key={t.id}>
                      <tr>
                        <td>{dateTime(t.createdAt)}</td>
                        <td><Link to={`/backoffice/giocatori/${t.proposerId}`}>{t.proposerUsername}</Link></td>
                        <td><Link to={`/backoffice/giocatori/${t.recipientId}`}>{t.recipientUsername}</Link></td>
                        <td className="bo-num">{num(t.offered)}</td>
                        <td className="bo-num">{num(t.requested)}</td>
                        <td><Status tone={TRADE_TONES[t.status]}>{TRADE_NAMES[t.status] ?? t.status}</Status></td>
                        <td>{dateTime(t.resolvedAt)}</td>
                        <td>
                          <button type="button" className="bo-link" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}>
                            {open === t.id ? tx('Chiudi') : tx('Carte')}
                          </button>
                        </td>
                      </tr>
                      {open === t.id && (
                        <tr className="bo-tabella__dettaglio">
                          <td colSpan={8}><TradeItems id={t.id} /></td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} size={SIZE} total={list.data.total} onPage={setPage} />
          </>
        ))}
    </Panel>
  )
}

function TradeItems({ id }: { id: string }) {
  const d = useLoad<TradeDetail>(() => getTrade(id), [id])
  if (!d.data) return <LoadState error={d.error} loading={d.loading} empty onRetry={() => void d.reload()} />
  const side = (s: string) => d.data!.items.filter((i) => i.side === s)
  const sides = [...new Set(d.data.items.map((i) => i.side))]
  return (
    <div className="bo-dash bo-dash--stretto">
      {sides.map((s) => (
        <div key={s}>
          <h3 className="bo-sotto">{s === 'OFFERED' ? tx('Offerte') : s === 'REQUESTED' ? tx('Chieste') : s}</h3>
          <ul className="bo-codici">
            {side(s).map((i) => (
              <li key={i.cardInstanceId}>
                <Link to={`/backoffice/carte/${i.cardCode}`}>{i.cardCode}</Link> <span className="bo-campo__hint">{tx('di {0}', i.ownerUsername)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

function MatchesList({ username }: { username: string }) {
  const [status, setStatus] = useState('')
  const [kind, setKind] = useState<SeriesKind | ''>('')
  const [page, setPage] = useState(0)
  const list = useLoad(() => listMatches({ status, kind, username, page, size: SIZE }), [status, kind, username, page])
  return (
    <Panel>
      <div className="bo-filtri-riga">
        <div className="bo-segmenti" role="group" aria-label={tx('Stato')}>
          {(
            [
              ['', tx('Tutte')],
              ['IN_PROGRESS', tx('In corso')],
              ['FINISHED', tx('Concluse')],
            ] as const
          ).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={status === v} onClick={() => (setPage(0), setStatus(v))}>{l}</button>
          ))}
        </div>
        <div className="bo-segmenti" role="group" aria-label={tx('Tipo')}>
          {(['', 'CHALLENGE', 'MATCHMAKING', 'RANKED'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={kind === k} onClick={() => (setPage(0), setKind(k))}>{k ? KIND_NAMES[k] : tx('Tutti')}</button>
          ))}
        </div>
      </div>
      <LoadState error={list.error} loading={list.loading} empty={!list.data} onRetry={() => void list.reload()} />
      {list.data &&
        (list.data.items.length === 0 ? (
          <p className="bo-vuoto">{tx('Nessuna partita.')}</p>
        ) : (
          <>
            <div className="bo-scorri">
              <table className="bo-tabella">
                <thead>
                  <tr>
                    <th scope="col">{tx('Iniziata')}</th>
                    <th scope="col">{tx('Tipo')}</th>
                    <th scope="col">{tx('Giocatori')}</th>
                    <th scope="col" className="bo-num">{tx('Giochi')}</th>
                    <th scope="col">{tx('Esito')}</th>
                    <th scope="col">{tx('Conclusa')}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((m) => (
                    <tr key={m.id}>
                      <td>{dateTime(m.createdAt)}</td>
                      <td>{KIND_NAMES[m.kind] ?? m.kind}</td>
                      <td>
                        <Link to={`/backoffice/giocatori/${m.playerAId}`}>{m.playerAUsername}</Link> {tx('contro')}{' '}
                        <Link to={`/backoffice/giocatori/${m.playerBId}`}>{m.playerBUsername}</Link>
                      </td>
                      <td className="bo-num">{num(m.games)}</td>
                      <td>{m.status === 'IN_PROGRESS' ? <Status tone="info">{tx('In corso')}</Status> : OUTCOME(m.outcome, m.playerAUsername, m.playerBUsername)}</td>
                      <td>{dateTime(m.finishedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} size={SIZE} total={list.data.total} onPage={setPage} />
          </>
        ))}
    </Panel>
  )
}

// ---------- Pubblicazioni del catalogo ----------
const SOURCE_NAMES: Record<string, string> = txAll({ seed: 'Avvio', draft: 'Bozza', import: 'Importazione' })

/** Backoffice, lo storico delle pubblicazioni del catalogo, per fazione. */
export function PublicationsPage() {
  const [faction, setFaction] = useState('')
  const [page, setPage] = useState(0)
  const list = useLoad(() => listPublications(faction, page, SIZE), [faction, page])
  return (
    <>
      <Head title={tx('Pubblicazioni')} lead={tx('Ogni versione del catalogo andata in gioco, fazione per fazione, dalla più recente.')} />
      <Panel>
        <div className="bo-segmenti" role="group" aria-label={tx('Fazione')}>
          {['', ...FACTIONS].map((f) => (
            <button key={f} type="button" aria-pressed={faction === f} onClick={() => (setPage(0), setFaction(f))}>{f ? factionName(f) : tx('Tutte')}</button>
          ))}
        </div>
        <LoadState error={list.error} loading={list.loading} empty={!list.data} onRetry={() => void list.reload()} />
        {list.data &&
          (list.data.items.length === 0 ? (
            <p className="bo-vuoto">{tx('Nessuna pubblicazione.')}</p>
          ) : (
            <>
              <div className="bo-scorri">
                <table className="bo-tabella">
                  <thead>
                    <tr>
                      <th scope="col">{tx('Quando')}</th>
                      <th scope="col">{tx('Fazione')}</th>
                      <th scope="col">{tx('Versione')}</th>
                      <th scope="col">{tx('Origine')}</th>
                      <th scope="col">{tx('Pubblicata da')}</th>
                      <th scope="col">{tx('Nota')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.data.items.map((p) => (
                      <tr key={p.id}>
                        <td>{dateTime(p.publishedAt)}</td>
                        <td>{factionName(p.faction)}</td>
                        <td>
                          <code>{p.versionLabel}</code>
                          {p.reactivated && <> <Status tone="info">{tx('Riattivata')}</Status></>}
                        </td>
                        <td>{SOURCE_NAMES[p.source] ?? p.source}</td>
                        <td>{p.publishedByUsername ?? '—'}</td>
                        <td className="bo-testo-lungo">{p.note ?? '—'}</td>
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

// ---------- Registro ----------
/** Backoffice, il registro delle azioni degli amministratori sugli account. */
export function AuditPage() {
  const [page, setPage] = useState(0)
  const list = useLoad(() => listAudit(undefined, page, SIZE), [page])
  return (
    <>
      <Head title={tx('Registro')} lead={tx('Tutto quello che gli amministratori hanno fatto sugli account, con il motivo.')} />
      <Panel>
        <LoadState error={list.error} loading={list.loading} empty={!list.data} onRetry={() => void list.reload()} />
        {list.data && (
          <>
            <AuditList items={list.data.items} showTarget />
            <Pager page={page} size={SIZE} total={list.data.total} onPage={setPage} />
          </>
        )}
      </Panel>
    </>
  )
}
