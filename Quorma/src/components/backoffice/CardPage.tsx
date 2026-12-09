import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import balanceData from '../../../../QUORMA-backend-engine/data/balance.json'
import evolutionData from '../../../../QUORMA-backend-engine/data/evolutions.json'
import keywordData from '../../../../QUORMA-backend-engine/data/keyword.json'
import { KINDS, KIND_NAMES, factionName, subfactionName } from '../../data/backoffice'
import { useAction, useReportDirty, useUnsaved, type PageProps } from '../../hooks/useBackoffice'
import {
  FACTIONS, SUBFACTIONS, addToSet, describeAbilities, draftCard, draftText, ensureDraft, factionOf, nameOf, removeDraftItem, removeFromSet, setRows, toGameCard,
  cardRows, type BackendFaction, type CardRow, type EngineCard,
} from '../../lib/admin'
import { SUITS, SUIT_NAMES, rankLabel } from '../../lib/cards'
import { ApiError, GENERIC } from '../../lib/api'
import type { AbilityText } from '../../lib/cardAbilities'
import { tx, useLang } from '../../lib/i18n'
import type { SuitId } from '../../types/deck'
import CardFace from '../cards/CardFace'
import TextForms from './TextForms'
import '../../styles/collection.css' // testo dell'effetto su magie ed equipaggiamenti
import { Btn, Confirm, ErrorBox, Field, Head, Numbers, Panel, Select, Tag, UnsavedDialog } from './parts'

type Props = PageProps & { row: CardRow | null } // null = carta nuova
type Report = (form: string, dirty: boolean) => void

/** Una carta: definizione (con bozza), testi e set. Di una carta pubblicata l'identità non si cambia. */
export default function CardPage({ row, ...page }: Props) {
  const { report, forget, blocker } = useUnsaved()
  return (
    <>
      <Head title={row ? nameOf(row.texts, row.code) : tx('Nuova carta')} lead={row?.code ?? tx('Entra nel gioco quando pubblichi la bozza.')}>
        {row?.inDraft && <Tag tone="petrolio">{row.published ? tx('Modifica in bozza') : tx('Nuova, in bozza')}</Tag>}
        <Link className="bo-link" to="/backoffice/carte">{tx('Tutte le carte')}</Link>
      </Head>
      {/* quando la carta entra o esce dalla bozza il modulo riparte dai valori giusti */}
      <Definition key={row ? `${row.code}-${row.inDraft}` : 'nuova'} {...page} row={row} report={report} forget={forget} />
      {row && <TextForms kind="CARD" code={row.code} texts={row.texts} live={!!row.published} report={report} reload={page.reload} notify={page.notify} />}
      {row?.published && <Membership {...page} row={row} />}
      <UnsavedDialog blocker={blocker} />
    </>
  )
}

// ---------- Definizione ----------
type Form = { code: string; kind: EngineCard['kind']; faction: BackendFaction; subfaction: string; suit: SuitId; rank: string; atk: string; def: string; abilities: string; sets: string[] }

const toForm = (row: CardRow | null): Form => {
  const c = row?.card
  const faction = c ? factionOf(c) : FACTIONS[0]
  return {
    code: row?.code ?? '',
    kind: c?.kind ?? 'CREATURE',
    faction,
    subfaction: c?.subfaction ?? SUBFACTIONS[faction][0],
    suit: c?.suit ?? SUITS[0],
    rank: String(c?.rank ?? 2),
    atk: String(c?.atk ?? 1000),
    def: String(c?.def ?? 1000),
    abilities: JSON.stringify(c?.abilities ?? [], null, 2),
    // Di una carta pubblicata qui contano solo i set che la bozza aggiunge: gli altri si cambiano subito, sotto.
    sets: row?.inDraft ? (c?.sets ?? []) : [],
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function parseAbilities(text: string): unknown[] | null {
  try {
    const value: unknown = JSON.parse(text)
    return Array.isArray(value) && value.every(isObject) ? value : null
  } catch {
    return null
  }
}

const whole = (s: string, min: number) => /^\d+$/.test(s.trim()) && Number(s) >= min && Number.isSafeInteger(Number(s))
const CODE = /^[A-Za-z0-9_-]{1,64}$/

function toCard(f: Form, abilities: unknown[]): EngineCard {
  const base = { id: f.code.trim(), kind: f.kind }
  const card: EngineCard =
    f.kind === 'CREATURE'
      ? { ...base, rank: Number(f.rank), suit: f.suit, subfaction: f.subfaction, atk: Number(f.atk), def: Number(f.def), abilities }
      : { ...base, faction: f.faction, abilities }
  return f.sets.length > 0 ? { ...card, sets: f.sets } : card
}

// Due moduli sono uguali se scrivono la stessa carta: spazi, ordine delle chiavi JSON e dei set non contano.
const canonical = (value: unknown) => JSON.stringify(value, (_key, v: unknown) => (isObject(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => x.localeCompare(y))) : v))
function signature(f: Form) {
  const abilities = parseAbilities(f.abilities)
  if (!abilities) return f.abilities
  const { atk, def, ...card } = toCard({ ...f, sets: [...f.sets].sort() }, abilities)
  return canonical(f.kind === 'CREATURE' ? { ...card, atk: Number.isNaN(atk) ? f.atk : atk, def: Number.isNaN(def) ? f.def : def } : card)
}

function Definition({ cat, reload, notify, row, report, forget }: Props & { report: Report; forget: () => void }) {
  const navigate = useNavigate()
  const saved = toForm(row)
  const [f, setF] = useState(saved)
  const [text, setText] = useState({ name: '', flavour: '' }) // solo per una carta nuova: il testo italiano è obbligatorio
  const [removing, setRemoving] = useState(false)
  const { busy, error, run } = useAction()
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setF((old) => ({ ...old, [key]: value }))

  const dirty = signature(f) !== signature(saved) || text.name !== '' || text.flavour !== ''
  useReportDirty(report, 'definizione', dirty)

  const isNew = !row
  const locked = !!row?.published
  const creature = f.kind === 'CREATURE'
  const abilities = parseAbilities(f.abilities)
  const code = f.code.trim()
  const codeError = isNew && code
    ? !CODE.test(code)
      ? tx('Lettere, cifre, trattino e trattino basso, fino a 64 caratteri.')
      : cardRows(cat).some((r) => r.code.toLowerCase() === code.toLowerCase()) ? tx('Questo codice esiste già.') : undefined
    : undefined
  const atkOk = !creature || whole(f.atk, 0)
  const defOk = !creature || whole(f.def, 1)
  const valid = abilities !== null && atkOk && defOk && code !== '' && !codeError && (!isNew || text.name.trim() !== '')

  const liveSets = new Set(cat.sets.map((s) => s.code))
  // Per una carta pubblicata, solo i set che nasceranno con la bozza (e quelli già scritti nella bozza).
  const setOptions = setRows(cat).filter((s) => !locked || !liveSets.has(s.code) || saved.sets.includes(s.code))

  const save = async () => {
    if (!valid || !abilities) return
    const ok = await run(async () => {
      const draft = await ensureDraft()
      // Il testo prima della carta: se una chiamata fallisce si può ripetere tutto, il backend sostituisce.
      if (isNew) await draftText(draft, 'CARD', code, 'it', { name: text.name.trim(), ...(text.flavour.trim() ? { flavour: text.flavour.trim() } : {}) })
      await draftCard(draft, toCard(f, abilities))
      await reload()
    })
    if (!ok) return
    notify(tx('Carta aggiunta alla bozza.'))
    if (isNew) {
      forget()
      navigate(`/backoffice/carte/${code}`, { replace: true })
    }
  }

  const remove = async () => {
    setRemoving(false)
    const ok = await run(async () => {
      if (!cat.draft || !row) return
      // Di una carta nuova se ne vanno anche i testi: senza la carta bloccherebbero la pubblicazione.
      if (!row.published) {
        for (const item of cat.draft.items) if (item.type === 'TEXT' && item.payload.kind === 'CARD' && item.payload.code === row.code) await removeDraftItem(cat.draft.draft.id, 'TEXT', item.key)
      }
      await removeDraftItem(cat.draft.draft.id, 'CARD', row.code)
      if (!row.published) {
        forget()
        navigate('/backoffice/carte', { replace: true })
      }
      await reload()
    })
    if (ok) notify(tx('Carta tolta dalla bozza.'))
  }

  const preview: CardRow = {
    ...(row ?? { code: code || '–', published: null, inDraft: false, sets: [], texts: { it: { name: text.name, extra: text.flavour } } }),
    faction: creature ? (SUBFACTIONS.POTENZE_ARTIFICIALI.includes(f.subfaction) ? 'POTENZE_ARTIFICIALI' : 'RESISTENZA_UMANA') : f.faction,
    card: toCard(f, abilities ?? []),
  }
  const described = useDescribed(code || '–', f.kind, abilities)

  return (
    <Panel title={tx('Definizione')} when="draft">
      <form
        className="bo-carta"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
      >
        <div className="bo-carta__anteprima">
          <CardFace card={toGameCard(preview, preview.card, described?.abilities)} sizes="220px" />
        </div>
        <div className="bo-modulo">
          {locked && row ? (
            <>
              <Numbers
                items={[
                  [tx('Tipo'), KIND_NAMES[f.kind]],
                  [tx('Fazione'), factionName(row.faction)],
                  ...(creature ? ([[tx('Sottofazione'), subfactionName(f.subfaction)], [tx('Seme'), SUIT_NAMES[f.suit]], [tx('Rango'), rankLabel(Number(f.rank))]] as [string, string][]) : []),
                ]}
              />
              <p className="bo-campo__hint">{tx('Questi dati non cambiano più dopo la pubblicazione.')}</p>
            </>
          ) : (
            <div className="bo-griglia">
              {isNew && (
                <Field label={tx('Codice')} hint={tx('Per esempio BASE-RES-MAG-24. Non si cambia più.')} error={codeError}>
                  {(a) => <input {...a} className="bo-input bo-codice" value={f.code} maxLength={64} required onChange={(e) => set('code', e.target.value)} />}
                </Field>
              )}
              <Select label={tx('Tipo')} value={f.kind} onChange={(v) => set('kind', v as Form['kind'])} options={KINDS.map((k) => ({ value: k, label: KIND_NAMES[k] }))} />
              {creature ? (
                <>
                  <Select
                    label={tx('Sottofazione')}
                    value={f.subfaction}
                    onChange={(v) => set('subfaction', v)}
                    options={FACTIONS.flatMap((fa) => SUBFACTIONS[fa].map((s) => ({ value: s, label: `${subfactionName(s)} (${factionName(fa)})` })))}
                  />
                  <Select label={tx('Seme')} value={f.suit} onChange={(v) => set('suit', v as SuitId)} options={SUITS.map((s) => ({ value: s, label: SUIT_NAMES[s] }))} />
                  <Select label={tx('Rango')} value={f.rank} onChange={(v) => set('rank', v)} options={Array.from({ length: 13 }, (_, i) => ({ value: String(i + 1), label: rankLabel(i + 1) }))} />
                </>
              ) : (
                <Select label={tx('Fazione')} value={f.faction} onChange={(v) => set('faction', v as BackendFaction)} options={FACTIONS.map((fa) => ({ value: fa, label: factionName(fa) }))} />
              )}
            </div>
          )}

          {creature && (
            <div className="bo-griglia">
              <Field label={tx('ATK di base')} error={atkOk ? undefined : tx('Un numero intero da 0 in su.')}>
                {(a) => <input {...a} className="bo-input" inputMode="numeric" value={f.atk} onChange={(e) => set('atk', e.target.value)} />}
              </Field>
              <Field label={tx('DEF di base')} error={defOk ? undefined : tx('Un numero intero da 1 in su.')}>
                {(a) => <input {...a} className="bo-input" inputMode="numeric" value={f.def} onChange={(e) => set('def', e.target.value)} />}
              </Field>
            </div>
          )}

          {isNew && (
            <>
              <Field label={tx('Nome in italiano')}>
                {(a) => <input {...a} className="bo-input" lang="it" value={text.name} maxLength={100} required onChange={(e) => setText({ ...text, name: e.target.value })} />}
              </Field>
              <Field label={tx('Testo di colore in italiano')}>
                {(a) => <textarea {...a} className="bo-input" lang="it" rows={3} value={text.flavour} onChange={(e) => setText({ ...text, flavour: e.target.value })} />}
              </Field>
            </>
          )}

          <Field
            label={tx('Abilità (formato del motore)')}
            hint={tx('Una lista JSON: parole chiave ed Evoluzioni con il loro id, effetti liberi con expansions.')}
            error={abilities ? undefined : tx('Non è una lista JSON di abilità.')}
          >
            {(a) => <textarea {...a} className="bo-input bo-codice" rows={10} spellCheck={false} value={f.abilities} onChange={(e) => set('abilities', e.target.value)} />}
          </Field>
          <AddAbility disabled={!abilities} onAdd={(ability) => abilities && set('abilities', JSON.stringify([...abilities, ability], null, 2))} />
          {abilities && abilities.length > 0 && (
            <div className="bo-abilita">
              <h3>{tx('Come le legge il giocatore')}</h3>
              {!described ? (
                <p className="bo-campo__hint" role="status">{tx('Lettura del testo…')}</p>
              ) : described.error ? (
                <p className="bo-campo__errore" role="alert">{described.error}</p>
              ) : (
                <>
                  {described.abilities.map((a, i) => (
                    <p key={i}><b>{a.name}</b> {a.text}</p>
                  ))}
                  {described.untexted > 0 && <p className="bo-campo__hint">{tx('Abilità senza un testo per il giocatore: {0}', described.untexted)}</p>}
                </>
              )}
            </div>
          )}

          {setOptions.length > 0 && (
            <fieldset className="bo-scelte">
              <legend>{locked ? tx('Set nuovi in cui entra con la bozza') : tx('Set')}</legend>
              {setOptions.map((s) => (
                <label key={s.code}>
                  <input type="checkbox" checked={f.sets.includes(s.code)} onChange={(e) => set('sets', e.target.checked ? [...f.sets, s.code] : f.sets.filter((c) => c !== s.code))} />
                  {nameOf(s.texts, s.code)}
                </label>
              ))}
            </fieldset>
          )}

          <ErrorBox error={error} />
          <div className="bo-azioni">
            <Btn main type="submit" disabled={busy || !valid || !dirty}>{row?.inDraft ? tx('Aggiorna la bozza') : tx('Metti in bozza')}</Btn>
            {row?.inDraft && <Btn disabled={busy} onClick={() => setRemoving(true)}>{tx('Togli dalla bozza')}</Btn>}
          </div>
        </div>
      </form>
      {removing && (
        <Confirm
          title={tx('Togliere la carta dalla bozza?')}
          text={row?.published ? tx('La modifica si perde, la carta pubblicata resta com’è.') : tx('La carta nuova e i suoi testi si perdono.')}
          confirm={tx('Togli dalla bozza')}
          onCancel={() => setRemoving(false)}
          onConfirm={() => void remove()}
        />
      )}
    </Panel>
  )
}

// ---------- Aggiunta di una parola chiave o di un'Evoluzione ----------
type ParamSpec = { values?: unknown[]; default?: unknown; required?: boolean }
type Definition = { name: string; params?: Record<string, ParamSpec> }
const DEFINITIONS = { ...keywordData, ...evolutionData } as unknown as Record<string, Definition>
const tuning = balanceData as unknown as Record<'keywords' | 'evolutions', Record<string, { params?: Record<string, unknown> }>>

// I parametri obbligatori e quelli di base del bilanciamento: un punto di partenza da correggere a mano.
function template(id: string) {
  const params: Record<string, unknown> = { ...(tuning.keywords[id] ?? tuning.evolutions[id])?.params }
  for (const [key, spec] of Object.entries(DEFINITIONS[id].params ?? {})) {
    if ((spec.required || spec.default !== undefined) && !(key in params)) params[key] = spec.default ?? spec.values?.[0] ?? 10
  }
  return Object.keys(params).length > 0 ? { id, params } : { id }
}

function AddAbility({ disabled, onAdd }: { disabled: boolean; onAdd: (ability: object) => void }) {
  const ids = Object.keys(DEFINITIONS)
    .filter((id) => /^(K|EVO)_/.test(id))
    .sort((a, b) => DEFINITIONS[a].name.localeCompare(DEFINITIONS[b].name))
  const [id, setId] = useState(ids[0])
  return (
    <div className="bo-aggiungi">
      <Select
        label={tx('Aggiungi una parola chiave o un’Evoluzione')}
        value={id}
        onChange={setId}
        disabled={disabled}
        options={ids.map((i) => ({ value: i, label: i.startsWith('EVO_') ? tx('{0} (Evoluzione)', DEFINITIONS[i].name) : DEFINITIONS[i].name }))}
      />
      <Btn disabled={disabled} onClick={() => onAdd(template(id))}>{tx('Aggiungi')}</Btn>
    </div>
  )
}

// ---------- Set di una carta pubblicata: ogni spunta vale subito ----------
function Membership({ cat, reload, notify, row }: PageProps & { row: CardRow }) {
  const { busy, error, run } = useAction()
  const [removing, setRemoving] = useState<string | null>(null)
  const change = async (set: string, inside: boolean) => {
    const ok = await run(async () => {
      await (inside ? addToSet(set, row.code) : removeFromSet(set, row.code))
      await reload()
    })
    if (ok) notify(inside ? tx('Carta aggiunta al set.') : tx('Carta tolta dal set.'))
  }
  if (cat.sets.length === 0) return null
  return (
    <Panel title={tx('Set della carta')} when="now">
      <fieldset className="bo-scelte" disabled={busy}>
        <legend className="sr-only">{tx('Set della carta')}</legend>
        {setRows(cat)
          .filter((s) => s.live)
          .map((s) => (
            <label key={s.code}>
              <input type="checkbox" checked={row.sets.includes(s.code)} onChange={(e) => (e.target.checked ? void change(s.code, true) : setRemoving(s.code))} />
              {nameOf(s.texts, s.code)}
            </label>
          ))}
      </fieldset>
      <ErrorBox error={error} />
      {removing && (
        <Confirm
          title={tx('Togliere la carta dal set?')}
          text={tx('Non uscirà più dai pacchetti di questo set. Resta nel gioco, nei mazzi e nelle collezioni.')}
          confirm={tx('Togli dal set')}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            setRemoving(null)
            void change(removing, false)
          }}
        />
      )}
    </Panel>
  )
}

type Described = { abilities: AbilityText[]; untexted: number; error?: string }

/** Il testo delle abilità come lo vede il giocatore (POST /admin/catalogue/abilities/describe), per la carta che si sta
 *  scrivendo: una chiamata poco dopo l'ultima modifica, nella lingua del sito. null = in lettura. */
function useDescribed(id: string, kind: EngineCard['kind'], abilities: unknown[] | null): Described | null {
  const [result, setResult] = useState<{ key: string; value: Described } | null>(null)
  const lang = useLang()
  const key = abilities ? `${lang}|${kind}|${JSON.stringify(abilities)}` : ''
  useEffect(() => {
    if (!abilities || !abilities.length) return
    let current = true
    const timer = window.setTimeout(() => {
      describeAbilities([{ id, kind, abilities }])
        .then(([c]) => current && setResult({ key, value: { abilities: c?.abilities ?? [], untexted: c?.untexted ?? 0 } }))
        .catch((err) => current && setResult({ key, value: { abilities: [], untexted: 0, error: err instanceof ApiError ? err.message : GENERIC } }))
    }, 400)
    return () => {
      current = false
      window.clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  if (!abilities || !abilities.length) return { abilities: [], untexted: 0 }
  return result?.key === key ? result.value : null
}
