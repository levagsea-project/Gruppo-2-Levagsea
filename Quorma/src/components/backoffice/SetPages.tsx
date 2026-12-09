import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { STATUSES, STATUS_NAMES } from '../../data/backoffice'
import { useAction, useReportDirty, useUnsaved, type PageProps } from '../../hooks/useBackoffice'
import { draftSet, draftText, ensureDraft, nameOf, removeDraftItem, setRows, updateSet, type SetRow, type SetStatus } from '../../lib/admin'
import { tx } from '../../lib/i18n'
import TextForms from './TextForms'
import { Btn, Confirm, ErrorBox, Field, Head, Panel, Select, Tag, UnsavedDialog } from './parts'

/** I set: quelli del gioco e quelli nuovi, in bozza. */
export function SetsPage({ cat }: PageProps) {
  const rows = setRows(cat)
  return (
    <>
      <Head title={tx('Set')} lead={tx('Un set in vendita rende acquistabili i suoi pacchetti.')}>
        <Link className="q-btn q-btn--argento" to="/backoffice/nuovo-set"><span className="q-btn__in">{tx('Nuovo set')}</span></Link>
      </Head>
      {rows.length === 0 ? (
        <p className="bo-vuoto">{tx('Nessun set. Creane uno o importa un file di set.')}</p>
      ) : (
        <div className="bo-scorri">
          <table className="bo-tabella">
            <thead>
              <tr>
                <th scope="col">{tx('Nome')}</th>
                <th scope="col">{tx('Codice')}</th>
                <th scope="col">{tx('Stato')}</th>
                <th scope="col">{tx('Uscita')}</th>
                <th scope="col">{tx('Chiusura')}</th>
                <th scope="col" className="bo-num">{tx('Carte')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr key={s.code}>
                  <th scope="row">
                    <Link to={`/backoffice/set/${s.code}`}>{nameOf(s.texts, s.code)}</Link> {!s.live && <Tag tone="petrolio">{tx('Nuovo, in bozza')}</Tag>}
                  </th>
                  <td className="bo-codice">{s.code}</td>
                  <td>{STATUS_NAMES[s.status]}</td>
                  <td>{s.releaseDate ?? '–'}</td>
                  <td>{s.closeDate ?? '–'}</td>
                  <td className="bo-num">{s.live?.cards ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

const CODE = /^[A-Z0-9_]{1,32}$/

/** Backoffice, un set: nuovo (`row` nullo) o esistente, con stato, date, nomi e carte. */
export function SetPage({ row, ...page }: PageProps & { row: SetRow | null }) {
  const { cat, reload, notify } = page
  const navigate = useNavigate()
  const { report, forget, blocker } = useUnsaved()
  const saved = { code: row?.code ?? '', status: row?.status ?? ('BOZZA' as SetStatus), release: row?.releaseDate ?? '', close: row?.closeDate ?? '', name: '', description: '' }
  const [f, setF] = useState(saved)
  const [asking, setAsking] = useState<'status' | 'remove' | null>(null)
  const { busy, error, run } = useAction()
  const set = (change: Partial<typeof f>) => setF((old) => ({ ...old, ...change }))

  const isNew = !row
  const live = !!row?.live
  const dirty = JSON.stringify(f) !== JSON.stringify(saved)
  useReportDirty(report, 'set', dirty)

  const codeError = isNew && f.code
    ? !CODE.test(f.code)
      ? tx('Lettere maiuscole, cifre e trattino basso, fino a 32 caratteri.')
      : setRows(cat).some((s) => s.code === f.code) ? tx('Questo codice esiste già.') : undefined
    : undefined
  const dateError = f.release && f.close && f.close < f.release ? tx('La chiusura viene prima dell’uscita.') : undefined
  const valid = !!f.code && !codeError && !dateError && (!isNew || f.name.trim() !== '')

  const save = async () => {
    setAsking(null)
    const ok = await run(async () => {
      const body = { status: f.status, release_date: f.release || null, close_date: f.close || null }
      if (live) await updateSet(f.code, body)
      else {
        const draft = await ensureDraft()
        if (isNew) await draftText(draft, 'SET', f.code, 'it', { name: f.name.trim(), ...(f.description.trim() ? { description: f.description.trim() } : {}) })
        await draftSet(draft, f.code, body)
      }
      await reload()
    })
    if (!ok) return
    notify(live ? tx('Set salvato.') : tx('Set aggiunto alla bozza.'))
    if (isNew) {
      forget()
      navigate(`/backoffice/set/${f.code}`, { replace: true })
    }
  }

  const remove = async () => {
    setAsking(null)
    const ok = await run(async () => {
      if (!cat.draft || !row) return
      const id = cat.draft.draft.id
      for (const item of cat.draft.items) if (item.type === 'TEXT' && item.payload.kind === 'SET' && item.payload.code === row.code) await removeDraftItem(id, 'TEXT', item.key)
      await removeDraftItem(id, 'SET', row.code)
      forget()
      navigate('/backoffice/set', { replace: true })
      await reload()
    })
    if (ok) notify(tx('Set tolto dalla bozza.'))
  }

  return (
    <>
      <Head title={row ? nameOf(row.texts, row.code) : tx('Nuovo set')} lead={row?.code ?? tx('Entra nel gioco quando pubblichi la bozza.')}>
        {row && !live && <Tag tone="petrolio">{tx('Nuovo, in bozza')}</Tag>}
        <Link className="bo-link" to="/backoffice/set">{tx('Tutti i set')}</Link>
      </Head>
      <Panel title={tx('Vendita')} when={live ? 'now' : 'draft'}>
        <form
          className="bo-modulo"
          onSubmit={(e) => {
            e.preventDefault()
            if (!valid) return
            if (live && f.status !== saved.status) setAsking('status')
            else void save()
          }}
        >
          <div className="bo-griglia">
            {isNew && (
              <Field label={tx('Codice')} hint={tx('Non si cambia più.')} error={codeError}>
                {(a) => <input {...a} className="bo-input bo-codice" value={f.code} maxLength={32} required onChange={(e) => set({ code: e.target.value.toUpperCase() })} />}
              </Field>
            )}
            <Select label={tx('Stato')} value={f.status} onChange={(v) => set({ status: v as SetStatus })} options={STATUSES.map((s) => ({ value: s, label: STATUS_NAMES[s] }))} />
            <Field label={tx('Data di uscita')}>
              {(a) => <input {...a} type="date" className="bo-input" value={f.release} onChange={(e) => set({ release: e.target.value })} />}
            </Field>
            <Field label={tx('Data di chiusura')} error={dateError}>
              {(a) => <input {...a} type="date" className="bo-input" value={f.close} onChange={(e) => set({ close: e.target.value })} />}
            </Field>
          </div>
          {isNew && (
            <>
              <Field label={tx('Nome in italiano')}>
                {(a) => <input {...a} className="bo-input" lang="it" value={f.name} maxLength={100} required onChange={(e) => set({ name: e.target.value })} />}
              </Field>
              <Field label={tx('Descrizione in italiano')}>
                {(a) => <textarea {...a} className="bo-input" lang="it" rows={3} value={f.description} onChange={(e) => set({ description: e.target.value })} />}
              </Field>
            </>
          )}
          <ErrorBox error={error} />
          <div className="bo-azioni">
            <Btn main type="submit" disabled={busy || !valid || !dirty}>{live ? tx('Salva subito') : row ? tx('Aggiorna la bozza') : tx('Metti in bozza')}</Btn>
            {row && !live && <Btn disabled={busy} onClick={() => setAsking('remove')}>{tx('Togli dalla bozza')}</Btn>}
          </div>
        </form>
      </Panel>
      {row && <TextForms kind="SET" code={row.code} texts={row.texts} live={live} report={report} reload={reload} notify={notify} />}
      {live && row && (
        <Panel title={tx('Carte del set')}>
          <p>
            <Link className="bo-link" to={`/backoffice/carte?set=${row.code}`}>{tx('Mostra le carte: {0}', row.live!.cards)}</Link>
          </p>
        </Panel>
      )}
      {asking === 'status' && (
        <Confirm
          title={tx('Cambiare lo stato del set?')}
          text={tx('Da “{0}” a “{1}”: vale subito per tutti i giocatori.', STATUS_NAMES[saved.status], STATUS_NAMES[f.status])}
          confirm={tx('Cambia stato')}
          onCancel={() => setAsking(null)}
          onConfirm={() => void save()}
        />
      )}
      {asking === 'remove' && (
        <Confirm
          title={tx('Togliere il set dalla bozza?')}
          text={tx('Il set nuovo e i suoi testi si perdono.')}
          confirm={tx('Togli dalla bozza')}
          onCancel={() => setAsking(null)}
          onConfirm={() => void remove()}
        />
      )}
      <UnsavedDialog blocker={blocker} />
    </>
  )
}
