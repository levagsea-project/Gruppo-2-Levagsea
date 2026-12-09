import { useState } from 'react'
import { Link } from 'react-router'
import { useAction, type PageProps } from '../../hooks/useBackoffice'
import { compareBatch, downloadJson, getExport, importBatch, type DriftReport, type ImportMode, type ImportResponse } from '../../lib/admin'
import { tx } from '../../lib/i18n'
import { Btn, Confirm, ErrorBox, Field, Head, Panel, PublishView, ReportView, Select } from './parts'

const MAX_BYTES = 5 * 1024 * 1024 // come catalogue.max-import-bytes nel backend

/** Catalogo in blocco: scaricarlo, confrontare un file di set, importarlo (prima una prova, poi davvero). */
export default function ImportPage({ cat, reload, notify }: PageProps) {
  const exporting = useAction()
  const work = useAction()
  const [file, setFile] = useState<{ name: string; batch: unknown } | null>(null)
  const [fileError, setFileError] = useState('')
  const [mode, setMode] = useState<ImportMode>('add-only')
  const [trial, setTrial] = useState<ImportResponse | null>(null)
  const [done, setDone] = useState<ImportResponse | null>(null)
  const [drift, setDrift] = useState<DriftReport | null>(null)
  const [asking, setAsking] = useState(false)

  // Un altro file o un'altra modalità: i risultati di prima non valgono più.
  const clear = () => {
    setTrial(null)
    setDone(null)
    setDrift(null)
    work.setError(null)
  }
  const choose = async (chosen: File | undefined) => {
    clear()
    setFile(null)
    setFileError('')
    if (!chosen) return
    if (chosen.size > MAX_BYTES) return setFileError(tx('Il file supera i 5 MB.'))
    try {
      setFile({ name: chosen.name, batch: JSON.parse(await chosen.text()) as unknown })
    } catch {
      setFileError(tx('Il file non è un JSON valido.'))
    }
  }

  const tryOut = () =>
    work.run(async () => {
      clear()
      setTrial(await importBatch(file!.batch, mode, true))
    })
  const compare = () =>
    work.run(async () => {
      clear()
      setDrift(await compareBatch(file!.batch))
    })
  const importNow = async () => {
    setAsking(false)
    const ok = await work.run(async () => {
      const response = await importBatch(file!.batch, mode, false)
      setTrial(null)
      setDone(response)
      await reload()
    })
    if (ok) notify(tx('Importazione riuscita.'))
  }
  const download = () =>
    exporting.run(async () => {
      downloadJson(`quorma-catalogo-${new Date().toISOString().slice(0, 10)}.json`, await getExport())
    })

  const blocked = !!cat.draft
  return (
    <>
      <Head title={tx('Importa ed esporta')} lead={tx('Lo stesso formato dei file di set (data/sets).')} />
      <Panel title={tx('Esporta')}>
        <p>{tx('Scarica carte, testi, set e pacchetti attivi. Puoi modificare il file e importarlo di nuovo.')}</p>
        <ErrorBox error={exporting.error} />
        <div className="bo-azioni"><Btn disabled={exporting.busy} onClick={() => void download()}>{tx('Scarica il catalogo')}</Btn></div>
      </Panel>
      <Panel title={tx('Importa o confronta')}>
        <div className="bo-modulo">
          {blocked && (
            <p className="bo-nota">
              {tx('Con una bozza aperta non si può importare: pubblicala o scartala prima.')} <Link className="bo-link" to="/backoffice/bozza">{tx('Vai alla bozza')}</Link>
            </p>
          )}
          <div className="bo-due">
            <Field label={tx('File di set (JSON, fino a 5 MB)')} error={fileError || undefined}>
              {(a) => <input {...a} type="file" accept="application/json,.json" className="bo-input" disabled={work.busy} onChange={(e) => void choose(e.target.files?.[0])} />}
            </Field>
            <Select
              label={tx('Modalità')}
              value={mode}
              disabled={work.busy}
              onChange={(v) => {
                clear()
                setMode(v as ImportMode)
              }}
              options={[
                { value: 'add-only', label: tx('Solo aggiunte: le carte esistenti non cambiano') },
                { value: 'upsert', label: tx('Aggiunte e modifiche') },
              ]}
            />
          </div>
          <ErrorBox error={work.error} />
          <div className="bo-azioni">
            <Btn disabled={!file || work.busy} onClick={() => void compare()}>{tx('Confronta')}</Btn>
            <Btn disabled={!file || work.busy || blocked} onClick={() => void tryOut()}>{tx('Prova senza salvare')}</Btn>
            <Btn main disabled={!file || work.busy || blocked || !trial?.report.ok} onClick={() => setAsking(true)}>{tx('Importa')}</Btn>
          </div>
          <p className="bo-campo__hint">{tx('Si importa dopo una prova riuscita.')}</p>
        </div>
      </Panel>
      {trial && <Panel title={tx('Prova')}><ReportView report={trial.report} /></Panel>}
      {done?.result && <Panel title={tx('Importazione')}><PublishView result={done.result} /></Panel>}
      {drift && <Panel title={tx('Confronto con il catalogo')}><DriftView drift={drift} /></Panel>}
      {asking && (
        <Confirm
          title={tx('Importare il file?')}
          text={tx('“{0}” entra subito nel gioco per tutti e non si può annullare.', file?.name)}
          confirm={tx('Importa')}
          onCancel={() => setAsking(false)}
          onConfirm={() => void importNow()}
        />
      )}
    </>
  )
}

function DriftView({ drift }: { drift: DriftReport }) {
  const lists: [string, string[]][] = [
    [tx('Carte del file che mancano nel gioco'), drift.missingCards],
    [tx('Carte diverse da quelle del gioco'), drift.changedCards],
    [tx('Carte del gioco che il file non ha'), drift.extraCards],
    [tx('Carte non ancora nei set indicati'), drift.missingLinks],
    [tx('Testi che mancano nel gioco'), drift.missingTexts],
    [tx('Testi diversi da quelli del gioco'), drift.differingTexts],
  ]
  return (
    <div className="bo-rapporto" role="status">
      <p className={drift.inSync ? 'bo-esito bo-esito--ok' : 'bo-esito bo-esito--no'}>{drift.inSync ? tx('Tutto quello che c’è nel file è già nel gioco.') : tx('Il file e il gioco sono diversi.')}</p>
      {lists.filter(([, items]) => items.length > 0).map(([label, items]) => (
        <details key={label} className="bo-dettagli">
          <summary>{label} ({items.length})</summary>
          <ul>{items.map((i) => <li key={i} className="bo-codice">{i}</li>)}</ul>
        </details>
      ))}
    </div>
  )
}
