import { Link, useSearchParams } from 'react-router'
import { KINDS, KIND_NAMES, factionName, subfactionName } from '../../data/backoffice'
import type { PageProps } from '../../hooks/useBackoffice'
import { FACTIONS, cardRows, nameOf, setRows, type CardRow } from '../../lib/admin'
import { SUIT_NAMES, rankLabel } from '../../lib/cards'
import { locale, tx } from '../../lib/i18n'
import { Field, Head, Panel, Select, Tag } from './parts'

const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const num = (n: number | undefined) => (n === undefined ? '–' : n.toLocaleString(locale()))

/** Tutte le carte, pubblicate e in bozza. I filtri stanno nell'indirizzo: tornando indietro si ritrovano. */
export default function CardsPage({ cat }: PageProps) {
  const [params, setParams] = useSearchParams()
  const get = (key: string) => params.get(key) ?? ''
  const set = (key: string, value: string) =>
    setParams(
      (p) => {
        if (value) p.set(key, value)
        else p.delete(key)
        return p
      },
      { replace: true, preventScrollReset: true },
    )

  const all = cardRows(cat)
  const words = normalize(get('q')).split(/\s+/).filter(Boolean)
  const matches = (r: CardRow) => {
    const text = normalize([r.code, ...Object.values(r.texts).map((t) => t.name)].join(' '))
    return (
      words.every((w) => text.includes(w)) &&
      (!get('fazione') || r.faction === get('fazione')) &&
      (!get('tipo') || r.card.kind === get('tipo')) &&
      (!get('set') || (get('set') === 'nessuno' ? r.sets.length === 0 : r.sets.includes(get('set')))) &&
      (!get('testo') || !r.texts.en) &&
      (!get('stato') || r.inDraft)
    )
  }
  const rows = all.filter(matches)
  const any = { value: '', label: tx('Tutti') }

  return (
    <>
      <Head title={tx('Carte')} lead={tx('{0} su {1}', rows.length, all.length)}>
        <Link className="q-btn q-btn--argento" to="/backoffice/nuova-carta"><span className="q-btn__in">{tx('Nuova carta')}</span></Link>
      </Head>
      <Panel>
        <div className="bo-filtri">
          <Field label={tx('Cerca per nome o codice')}>
            {(a) => <input {...a} type="search" className="bo-input" value={get('q')} onChange={(e) => set('q', e.target.value)} />}
          </Field>
          <Select label={tx('Fazione')} value={get('fazione')} onChange={(v) => set('fazione', v)} options={[{ value: '', label: tx('Tutte') }, ...FACTIONS.map((f) => ({ value: f, label: factionName(f) }))]} />
          <Select label={tx('Tipo')} value={get('tipo')} onChange={(v) => set('tipo', v)} options={[any, ...KINDS.map((k) => ({ value: k, label: KIND_NAMES[k] }))]} />
          <Select
            label={tx('Set')}
            value={get('set')}
            onChange={(v) => set('set', v)}
            options={[any, ...setRows(cat).map((s) => ({ value: s.code, label: nameOf(s.texts, s.code) })), { value: 'nessuno', label: tx('In nessun set') }]}
          />
          <Select label={tx('Testi')} value={get('testo')} onChange={(v) => set('testo', v)} options={[any, { value: 'senza-en', label: tx('Senza inglese') }]} />
          <Select label={tx('Stato')} value={get('stato')} onChange={(v) => set('stato', v)} options={[any, { value: 'bozza', label: tx('In bozza') }]} />
        </div>
      </Panel>
      {rows.length === 0 ? (
        <p className="bo-vuoto">{tx('Nessuna carta corrisponde ai filtri.')}</p>
      ) : (
        <div className="bo-scorri">
          <table className="bo-tabella">
            <thead>
              <tr>
                <th scope="col">{tx('Nome')}</th>
                <th scope="col">{tx('Codice')}</th>
                <th scope="col">{tx('Tipo')}</th>
                <th scope="col">{tx('Appartenenza')}</th>
                <th scope="col">{tx('Seme e rango')}</th>
                <th scope="col" className="bo-num">ATK</th>
                <th scope="col" className="bo-num">DEF</th>
                <th scope="col">{tx('Set')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.code}>
                  <th scope="row">
                    <Link to={`/backoffice/carte/${r.code}`}>{nameOf(r.texts, r.code)}</Link>{' '}
                    {r.inDraft && <Tag tone="petrolio">{r.published ? tx('Modifica in bozza') : tx('Nuova, in bozza')}</Tag>}
                  </th>
                  <td className="bo-codice">{r.code}</td>
                  <td>{KIND_NAMES[r.card.kind]}</td>
                  <td>{r.card.subfaction ? subfactionName(r.card.subfaction) : factionName(r.faction)}</td>
                  <td>{r.card.suit ? `${SUIT_NAMES[r.card.suit]} ${rankLabel(r.card.rank ?? null)}` : '–'}</td>
                  <td className="bo-num">{num(r.card.atk)}</td>
                  <td className="bo-num">{num(r.card.def)}</td>
                  <td>{r.sets.join(', ') || '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
