import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { TIER_NAMES, type Tier } from '../../data/cardArt'
import { useAction, useReportDirty, useUnsaved, type PageProps } from '../../hooks/useBackoffice'
import { TIERS, deletePack, draftPack, ensureDraft, nameOf, packRows, putPack, removeDraftItem, setRows, type PackRow, type TierCode } from '../../lib/admin'
import { locale, tx } from '../../lib/i18n'
import { Btn, Confirm, ErrorBox, Field, Head, Panel, Select, Tag, UnsavedDialog } from './parts'
import TextForms from './TextForms'

const tierName = (t: TierCode) => TIER_NAMES[Number(t.slice(-1)) as Tier]

/** I tipi di pacchetto: cosa contengono e quanto costano. */
export function PacksPage({ cat }: PageProps) {
  const rows = packRows(cat)
  return (
    <>
      <Head title={tx('Pacchetti')} lead={tx('Prezzi in Schegge e carte per Tier.')}>
        <Link className="q-btn q-btn--argento" to="/backoffice/nuovo-pacchetto"><span className="q-btn__in">{tx('Nuovo pacchetto')}</span></Link>
      </Head>
      {rows.length === 0 ? (
        <p className="bo-vuoto">{tx('Nessun tipo di pacchetto.')}</p>
      ) : (
        <div className="bo-scorri">
          <table className="bo-tabella">
            <thead>
              <tr>
                <th scope="col">{tx('Codice')}</th>
                <th scope="col">{tx('Set')}</th>
                <th scope="col" className="bo-num">{tx('Prezzo')}</th>
                {TIERS.map((t) => (
                  <th key={t} scope="col" className="bo-num">{tierName(t)}</th>
                ))}
                <th scope="col" className="bo-num">{tx('Magie ed equip.')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.code}>
                  <th scope="row">
                    <Link to={`/backoffice/pacchetti/${p.code}`}>{nameOf(p.texts, p.code)}</Link>{nameOf(p.texts, p.code) !== p.code && <> <code className="bo-codice">{p.code}</code></>} {p.body.featured && <Tag tone="brace">{tx('In evidenza')}</Tag>}{' '}
                    {p.body.on_sale === false && <Tag>{tx('Non in vendita')}</Tag>}{' '}
                    {!p.live && <Tag tone="petrolio">{tx('Nuovo, in bozza')}</Tag>}
                  </th>
                  <td>{p.body.set}</td>
                  <td className="bo-num">{p.body.price.toLocaleString(locale())}</td>
                  {TIERS.map((t) => (
                    <td key={t} className="bo-num">{p.body.slots[t]}</td>
                  ))}
                  <td className="bo-num">{p.body.support_slots}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

const CODE = /^[a-z0-9_]{1,32}$/
const whole = (s: string, min: number, max = Number.MAX_SAFE_INTEGER) => /^\d+$/.test(s.trim()) && Number(s) >= min && Number(s) <= max

/** Backoffice, un tipo di pacchetto: nuovo (`row` nullo) o esistente, con set, prezzo, carte per Tier e nomi. */
export function PackPage({ cat, reload, notify, row }: PageProps & { row: PackRow | null }) {
  const navigate = useNavigate()
  const { report, forget, blocker } = useUnsaved()
  const sets = setRows(cat)
  const b = row?.body
  const saved = {
    code: row?.code ?? '',
    set: b?.set ?? sets[0]?.code ?? '',
    price: String(b?.price ?? 200),
    slots: Object.fromEntries(TIERS.map((t) => [t, String(b?.slots[t] ?? 0)])) as Record<TierCode, string>,
    support: String(b?.support_slots ?? 0),
    featured: b?.featured ?? false,
    onSale: b?.on_sale ?? true,
  }
  const [f, setF] = useState(saved)
  const [asking, setAsking] = useState<'save' | 'remove' | null>(null)
  const { busy, error, run } = useAction()
  const set = (change: Partial<typeof f>) => setF((old) => ({ ...old, ...change }))

  const isNew = !row
  const live = !!row?.live
  const dirty = JSON.stringify(f) !== JSON.stringify(saved)
  useReportDirty(report, 'pacchetto', dirty)

  const codeError = isNew && f.code
    ? !CODE.test(f.code)
      ? tx('Lettere minuscole, cifre e trattino basso, fino a 32 caratteri.')
      : packRows(cat).some((p) => p.code === f.code) ? tx('Questo codice esiste già.') : undefined
    : undefined
  const priceOk = whole(f.price, 1)
  const slotError = (s: string) => (whole(s, 0, 1000) ? undefined : tx('Da 0 a 1000.'))
  const counts = [...TIERS.map((t) => f.slots[t]), f.support]
  const slotsOk = counts.every((s) => !slotError(s))
  const total = slotsOk ? counts.reduce((sum, s) => sum + Number(s), 0) : 0
  const valid = !!f.code && !codeError && !!f.set && priceOk && slotsOk && total > 0

  const save = async () => {
    setAsking(null)
    const ok = await run(async () => {
      const body = {
        set: f.set,
        price: Number(f.price),
        slots: Object.fromEntries(TIERS.map((t) => [t, Number(f.slots[t])])) as Record<TierCode, number>,
        support_slots: Number(f.support),
        featured: f.featured,
        on_sale: f.onSale,
      }
      if (live) await putPack(f.code, body)
      else await draftPack(await ensureDraft(), f.code, body)
      await reload()
    })
    if (!ok) return
    notify(live ? tx('Pacchetto salvato.') : tx('Pacchetto aggiunto alla bozza.'))
    if (isNew) {
      forget()
      navigate(`/backoffice/pacchetti/${f.code}`, { replace: true })
    }
  }

  const remove = async () => {
    setAsking(null)
    const ok = await run(async () => {
      if (!row) return
      if (live) await deletePack(row.code)
      else if (cat.draft) await removeDraftItem(cat.draft.draft.id, 'PACK_TYPE', row.code)
      forget()
      navigate('/backoffice/pacchetti', { replace: true })
      await reload()
    })
    if (ok) notify(live ? tx('Pacchetto eliminato.') : tx('Pacchetto tolto dalla bozza.'))
  }

  return (
    <>
      <Head title={row ? nameOf(row.texts, row.code) : tx('Nuovo pacchetto')} lead={row ? row.code : tx('Nasce dalla bozza, così il motore controlla che il set basti a riempirlo.')}>
        {row && !live && <Tag tone="petrolio">{tx('Nuovo, in bozza')}</Tag>}
        <Link className="bo-link" to="/backoffice/pacchetti">{tx('Tutti i pacchetti')}</Link>
      </Head>
      <Panel title={tx('Contenuto e prezzo')} when={live ? 'now' : 'draft'}>
        <form
          className="bo-modulo"
          onSubmit={(e) => {
            e.preventDefault()
            if (!valid) return
            if (live) setAsking('save')
            else void save()
          }}
        >
          <div className="bo-griglia">
            {isNew && (
              <Field label={tx('Codice')} hint={tx('Il nome mostrato ai giocatori si scrive dopo, nella sezione Testi del pacchetto.')} error={codeError}>
                {(a) => <input {...a} className="bo-input bo-codice" value={f.code} maxLength={32} required onChange={(e) => set({ code: e.target.value.toLowerCase() })} />}
              </Field>
            )}
            <Select
              label={tx('Set')}
              value={f.set}
              disabled={live}
              hint={live ? tx('Il set di un pacchetto esistente non si cambia.') : undefined}
              onChange={(v) => set({ set: v })}
              options={sets.map((s) => ({ value: s.code, label: nameOf(s.texts, s.code) }))}
            />
            <Field label={tx('Prezzo in Schegge')} error={priceOk ? undefined : tx('Un numero intero da 1 in su.')}>
              {(a) => <input {...a} className="bo-input" inputMode="numeric" value={f.price} onChange={(e) => set({ price: e.target.value })} />}
            </Field>
          </div>
          <div className="bo-griglia">
            {TIERS.map((t) => (
              <Field key={t} label={tx('Creature: {0}', tierName(t))} error={slotError(f.slots[t])}>
                {(a) => <input {...a} className="bo-input" inputMode="numeric" value={f.slots[t]} onChange={(e) => set({ slots: { ...f.slots, [t]: e.target.value } })} />}
              </Field>
            ))}
            <Field label={tx('Magie ed equipaggiamenti')} error={slotError(f.support)}>
              {(a) => <input {...a} className="bo-input" inputMode="numeric" value={f.support} onChange={(e) => set({ support: e.target.value })} />}
            </Field>
          </div>
          <p className={slotsOk && total === 0 ? 'bo-campo__errore' : 'bo-campo__hint'}>{tx('Carte per pacchetto: {0}', total)}</p>
          <div className="bo-scelte">
            <label>
              <input type="checkbox" checked={f.featured} onChange={(e) => set({ featured: e.target.checked })} />
              {tx('In evidenza nel Negozio')}
            </label>
            <label>
              <input type="checkbox" checked={f.onSale} onChange={(e) => set({ onSale: e.target.checked })} />
              {tx('In vendita nel Negozio')}
            </label>
          </div>
          <p className="bo-campo__hint">{tx('Togliere la vendita vale solo per questo tipo: il set e gli altri pacchetti restano in vendita.')}</p>
          <ErrorBox error={error} />
          <div className="bo-azioni">
            <Btn main type="submit" disabled={busy || !valid || !dirty}>{live ? tx('Salva subito') : row ? tx('Aggiorna la bozza') : tx('Metti in bozza')}</Btn>
            {row && <Btn disabled={busy} onClick={() => setAsking('remove')}>{live ? tx('Elimina') : tx('Togli dalla bozza')}</Btn>}
          </div>
        </form>
      </Panel>
      {/* il nome per lingua (facoltativo): subito se il pacchetto è nel gioco, altrimenti nella bozza */}
      {row && <TextForms kind="PACK_TYPE" code={row.code} texts={row.texts} live={live} report={report} reload={reload} notify={notify} />}
      {asking === 'save' && (
        <Confirm
          title={tx('Salvare il pacchetto?')}
          text={tx('Prezzo e contenuto cambiano subito nel Negozio, senza il controllo del motore.')}
          confirm={tx('Salva subito')}
          onCancel={() => setAsking(null)}
          onConfirm={() => void save()}
        />
      )}
      {asking === 'remove' && (
        <Confirm
          title={live ? tx('Eliminare il pacchetto?') : tx('Togliere il pacchetto dalla bozza?')}
          text={live ? tx('Sparisce subito dal Negozio. Si può eliminare solo se nessuno ne ha mai aperto uno.') : tx('Il pacchetto nuovo si perde.')}
          confirm={live ? tx('Elimina') : tx('Togli dalla bozza')}
          onCancel={() => setAsking(null)}
          onConfirm={() => void remove()}
        />
      )}
      <UnsavedDialog blocker={blocker} />
    </>
  )
}
