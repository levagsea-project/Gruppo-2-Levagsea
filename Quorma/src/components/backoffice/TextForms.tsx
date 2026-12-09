import { useState } from 'react'
import { localesFor } from '../../data/backoffice'
import { useAction, useReportDirty, type PageProps } from '../../hooks/useBackoffice'
import { draftText, ensureDraft, putText, type TextEntry, type TextKind } from '../../lib/admin'
import { tx } from '../../lib/i18n'
import { Btn, ErrorBox, Field, Panel } from './parts'

type Report = (form: string, dirty: boolean) => void
type Props = Pick<PageProps, 'reload' | 'notify'> & {
  kind: TextKind
  code: string
  texts: Record<string, TextEntry>
  /** esiste già nel gioco: il testo si cambia subito, altrimenti va nella bozza */
  live: boolean
  report: Report
}

/** I testi di una carta, di un set o di un tipo di pacchetto (solo il nome, facoltativo), un modulo per lingua. */
export default function TextForms(props: Props) {
  return (
    <Panel title={tx('Testi')} when={props.live ? 'now' : 'draft'}>
      <div className="bo-due">
        {localesFor(Object.keys(props.texts)).map((l) => (
          <LocaleForm key={l} {...props} language={l} />
        ))}
      </div>
    </Panel>
  )
}

function LocaleForm({ kind, code, texts, live, report, language, reload, notify }: Props & { language: string }) {
  const saved = texts[language] ?? { name: '', extra: '' }
  const [name, setName] = useState(saved.name)
  const [extra, setExtra] = useState(saved.extra)
  const { busy, error, run } = useAction()
  const dirty = name !== saved.name || extra !== saved.extra
  useReportDirty(report, `testo-${language}`, dirty)

  const save = () =>
    run(async () => {
      const field = kind === 'CARD' ? 'flavour' : 'description'
      const text = extra.trim() || null // null toglie il testo; in bozza il campo vuoto non si manda
      const body = kind === 'PACK_TYPE' ? { name: name.trim() } : live || text ? { name: name.trim(), [field]: text } : { name: name.trim() }
      if (live) await putText(kind, code, language, body)
      else await draftText(await ensureDraft(), kind, code, language, body)
      // I campi restano uguali a ciò che si è salvato: senza spazi di troppo.
      setName(name.trim())
      setExtra(extra.trim())
      await reload()
      notify(live ? tx('Testo salvato.') : tx('Testo aggiunto alla bozza.'))
    })

  const title = language === 'it' ? tx('Italiano') : language === 'en' ? tx('Inglese') : language
  return (
    <form
      className="bo-modulo"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <h3>{title}</h3>
      <Field label={tx('Nome')} hint={kind === 'PACK_TYPE' ? tx('Senza nome il Negozio mostra il codice.') : language === 'it' ? tx('Obbligatorio in italiano.') : undefined}>
        {(a) => <input {...a} className="bo-input" lang={language} value={name} maxLength={100} required onChange={(e) => setName(e.target.value)} />}
      </Field>
      {kind !== 'PACK_TYPE' && (
        <Field label={kind === 'CARD' ? tx('Testo di colore') : tx('Descrizione')}>
          {(a) => <textarea {...a} className="bo-input" lang={language} rows={4} value={extra} onChange={(e) => setExtra(e.target.value)} />}
        </Field>
      )}
      <ErrorBox error={error} />
      <div className="bo-azioni">
        <Btn type="submit" disabled={busy || !dirty || !name.trim()}>{live ? tx('Salva subito') : tx('Metti in bozza')}</Btn>
      </div>
    </form>
  )
}
