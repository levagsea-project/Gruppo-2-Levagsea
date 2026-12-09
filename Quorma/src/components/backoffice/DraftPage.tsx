import { useState } from 'react'
import { Link } from 'react-router'
import { ITEM_NAMES } from '../../data/backoffice'
import { useAction, type PageProps } from '../../hooks/useBackoffice'
import {
  discardDraft, draftItems, openDraft, previewDraft, publishDraft, rebaseDraft, removeDraftItem,
  type DraftDetail, type DraftItem, type DraftReport, type ItemType, type PublishResult,
} from '../../lib/admin'
import { locale, tx } from '../../lib/i18n'
import { Btn, Confirm, ErrorBox, Field, Head, Panel, PublishView, ReportView } from './parts'

const TYPES: ItemType[] = ['CARD', 'SET', 'PACK_TYPE', 'TEXT']

/** La bozza: si riempie dalle altre pagine, qui si controlla e si pubblica. Ce n'è una sola aperta per volta. */
export default function DraftPage(page: PageProps) {
  const { cat, reload, notify } = page
  const [note, setNote] = useState('')
  const [result, setResult] = useState<PublishResult | null>(null)
  const { busy, error, run } = useAction()
  const { draft } = cat

  const open = async () => {
    const ok = await run(async () => {
      await openDraft(note)
      await reload()
    })
    if (!ok) return void reload() // se l'ha appena aperta qualcun altro, si vede quella
    setNote('')
    setResult(null)
    notify(tx('Bozza aperta.'))
  }

  if (draft) return <OpenDraft key={draft.draft.id} {...page} draft={draft} onPublished={setResult} />
  return (
    <>
      <Head title={tx('Bozza')} lead={tx('Carte, set e pacchetti nuovi si preparano in una bozza e si pubblicano insieme.')} />
      {result && <Panel title={tx('Ultima pubblicazione')}><PublishView result={result} /></Panel>}
      <Panel title={tx('Nessuna bozza aperta')}>
        <form
          className="bo-modulo"
          onSubmit={(e) => {
            e.preventDefault()
            void open()
          }}
        >
          <Field label={tx('Nota (facoltativa)')} hint={tx('La bozza si apre anche da sola quando ci metti la prima carta.')}>
            {(a) => <input {...a} className="bo-input" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />}
          </Field>
          <ErrorBox error={error} />
          <div className="bo-azioni"><Btn main type="submit" disabled={busy}>{tx('Apri una bozza')}</Btn></div>
        </form>
      </Panel>
    </>
  )
}

const linkFor = (item: DraftItem) => {
  const base = { CARD: 'carte', SET: 'set', PACK_TYPE: 'pacchetti' } as const
  if (item.type !== 'TEXT') return `/backoffice/${base[item.type]}/${item.key}`
  return `/backoffice/${item.payload.kind === 'SET' ? 'set' : 'carte'}/${String(item.payload.code)}`
}

function OpenDraft({ cat, reload, notify, draft, onPublished }: PageProps & { draft: DraftDetail; onPublished: (r: PublishResult | null) => void }) {
  const { id, note, createdAt } = draft.draft
  const [asking, setAsking] = useState<'publish' | 'discard' | null>(null)
  // Il controllo vale per il contenuto su cui è stato fatto: cambiando la bozza va rifatto.
  const contents = JSON.stringify(draft.items)
  const [check, setCheck] = useState<{ contents: string; report: DraftReport } | null>(null)
  const report = check?.contents === contents ? check.report : null
  const { busy, error, run } = useAction()

  const verify = () => run(async () => setCheck({ contents, report: await previewDraft(id) }))

  const publish = async () => {
    setAsking(null)
    const ok = await run(async () => {
      const result = await publishDraft(id, '')
      onPublished(result)
      notify(tx('Pubblicazione riuscita.'))
      await reload()
    })
    if (!ok) setCheck(null)
  }
  const discard = async () => {
    setAsking(null)
    const ok = await run(async () => {
      await discardDraft(id)
      onPublished(null)
      await reload()
    })
    if (ok) notify(tx('Bozza scartata.'))
  }
  const rebase = async () => {
    const ok = await run(async () => {
      await rebaseDraft(id)
      setCheck(null)
      await reload()
    })
    if (ok) notify(tx('Bozza allineata al catalogo attuale: controllala di nuovo.'))
  }
  const remove = async (item: DraftItem) => {
    const ok = await run(async () => {
      await removeDraftItem(id, item.type, item.key)
      await reload()
    })
    if (ok) notify(tx('Elemento tolto dalla bozza.'))
  }

  const empty = draft.items.length === 0
  return (
    <>
      <Head title={tx('Bozza')} lead={[note, tx('Aperta il {0}', new Date(createdAt).toLocaleString(locale()))].filter(Boolean).join(' · ')}>
        <Btn disabled={busy || empty} onClick={() => void verify()}>{tx('Controlla la bozza')}</Btn>
        <Btn main disabled={busy || !report?.ok} onClick={() => setAsking('publish')}>{tx('Pubblica')}</Btn>
      </Head>
      <ErrorBox error={error}>
        {error?.code === 'catalogue.draft_stale' && <Btn disabled={busy} onClick={() => void rebase()}>{tx('Allinea al catalogo attuale')}</Btn>}
        {(error?.code === 'catalogue.draft_closed' || error?.code === 'catalogue.draft_not_found') && <Btn onClick={() => void reload()}>{tx('Ricarica')}</Btn>}
      </ErrorBox>
      {report ? (
        <Panel title={tx('Controllo')}><ReportView report={report} /></Panel>
      ) : (
        !empty && <p className="bo-vuoto">{tx('Per pubblicare, prima controlla la bozza.')}</p>
      )}
      {empty && <p className="bo-vuoto">{tx('La bozza è vuota: aggiungi qualcosa da Carte, Set o Pacchetti.')}</p>}
      {TYPES.map((type) => {
        const items = draftItems(cat, type)
        return (
          items.length > 0 && (
            <Panel key={type} title={`${ITEM_NAMES[type]} (${items.length})`}>
              <ul className="bo-elenco">
                {items.map((item) => (
                  <li key={item.key}>
                    <Link to={linkFor(item)} className="bo-codice">{item.key}</Link>
                    {item.type === 'TEXT' && <span>{String(item.payload.name ?? '')}</span>}
                    <button type="button" className="bo-link" disabled={busy} aria-label={tx('Togli {0} dalla bozza', item.key)} onClick={() => void remove(item)}>{tx('Togli')}</button>
                  </li>
                ))}
              </ul>
            </Panel>
          )
        )
      })}
      <Panel title={tx('Altre azioni')}>
        <div className="bo-azioni">
          <Btn disabled={busy} onClick={() => void rebase()}>{tx('Allinea al catalogo attuale')}</Btn>
          <Btn disabled={busy} onClick={() => setAsking('discard')}>{tx('Scarta la bozza')}</Btn>
        </div>
      </Panel>
      {asking === 'publish' && (
        <Confirm
          title={tx('Pubblicare la bozza?')}
          text={tx('Le modifiche entrano nel gioco per tutti e non si possono annullare. I mazzi si aggiornano quando i giocatori accedono.')}
          confirm={tx('Pubblica')}
          onCancel={() => setAsking(null)}
          onConfirm={() => void publish()}
        />
      )}
      {asking === 'discard' && (
        <Confirm
          title={tx('Scartare la bozza?')}
          text={tx('Si perdono tutti i {0} elementi. Il gioco resta com’è.', draft.items.length)}
          confirm={tx('Scarta la bozza')}
          onCancel={() => setAsking(null)}
          onConfirm={() => void discard()}
        />
      )}
    </>
  )
}
