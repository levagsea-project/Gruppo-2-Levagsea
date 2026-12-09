import { useEffect, useId, useRef, type ReactNode } from 'react'
import { factionName } from '../../data/backoffice'
import { label } from '../../lib/api'
import type { useUnsaved } from '../../hooks/useBackoffice'
import type { AdminError, DraftReport, Problem, PublishResult } from '../../lib/admin'
import { tx } from '../../lib/i18n'
import '../../styles/away.css'

// Pezzi comuni delle pagine del backoffice.

/** Un pulsante del design system: argento se è l'azione principale (`main`), acciaio altrimenti. */
export function Btn({ children, main = false, type = 'button', disabled, onClick }: { children: ReactNode; main?: boolean; type?: 'button' | 'submit'; disabled?: boolean; onClick?: () => void }) {
  return (
    <button type={type} className={`q-btn ${main ? 'q-btn--argento' : 'q-btn--acciaio'}`} disabled={disabled} onClick={onClick}>
      <span className="q-btn__in">{children}</span>
    </button>
  )
}

/** Titolo di pagina con le azioni a destra. */
export function Head({ title, lead, children }: { title: string; lead?: string; children?: ReactNode }) {
  return (
    <header className="bo-testa">
      <div>
        <h1>{title}</h1>
        {lead && <p>{lead}</p>}
      </div>
      {children && <div className="bo-azioni">{children}</div>}
    </header>
  )
}

/** Riquadro con titolo. `when` dice se quello che si salva qui vale subito o passa dalla bozza. */
export function Panel({ title, when, children }: { title?: string; when?: 'now' | 'draft'; children: ReactNode }) {
  return (
    <section className="bo-pannello">
      {title && (
        <div className="bo-pannello__testa">
          <h2>{title}</h2>
          {when && <Tag tone={when === 'now' ? 'brace' : 'petrolio'}>{when === 'now' ? tx('Vale subito') : tx('Passa dalla bozza')}</Tag>}
        </div>
      )}
      {children}
    </section>
  )
}

/** Un'etichetta colorata (stato, tipo…). */
export function Tag({ tone = 'grigio', children }: { tone?: 'grigio' | 'petrolio' | 'brace'; children: ReactNode }) {
  return <span className={`bo-tag bo-tag--${tone}`}>{children}</span>
}

/** Un campo con etichetta, suggerimento ed errore collegati al controllo. */
export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: (a: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode }) {
  const id = useId()
  const message = error ?? hint
  return (
    <div className="bo-campo">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': message ? `${id}-msg` : undefined, 'aria-invalid': error ? true : undefined })}
      {message && <p id={`${id}-msg`} className={error ? 'bo-campo__errore' : 'bo-campo__hint'}>{message}</p>}
    </div>
  )
}

/** Un menu a tendina con etichetta e, se serve, un aiuto sotto. */
export function Select({ label, value, options, onChange, disabled, hint }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; disabled?: boolean; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      {(a) => (
        <select {...a} className="bo-input" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      )}
    </Field>
  )
}

/** Un errore del backend, con il suo dettaglio tecnico e i problemi della bozza quando ci sono. */
export function ErrorBox({ error, children }: { error: AdminError | null; children?: ReactNode }) {
  if (!error) return null
  return (
    <div className="bo-errore" role="alert">
      <p>{error.message}</p>
      {error.reason && <p className="bo-tecnico">{tx('Dettaglio tecnico: {0}', error.reason)}</p>}
      {error.report && <Problems items={error.report.problems} />}
      {children}
    </div>
  )
}

function Problems({ items }: { items: Problem[] }) {
  return (
    <ul className="bo-problemi">
      {items.map((p, i) => (
        <li key={i}>
          <b>{label(p.code) ?? p.code}</b>
          <span>{[p.subject, p.faction && factionName(p.faction)].filter(Boolean).join(' · ')}</span>
          <span className="bo-tecnico">{p.message}</span>
        </li>
      ))}
    </ul>
  )
}

/** Una fila di cifre: etichetta e valore. */
export function Numbers({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="bo-numeri">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Cosa farebbe la bozza, o perché non si può pubblicare. */
export function ReportView({ report }: { report: DraftReport }) {
  return (
    <div className="bo-rapporto" role="status">
      <p className={report.ok ? 'bo-esito bo-esito--ok' : 'bo-esito bo-esito--no'}>
        {report.ok ? tx('Nessun problema: si può pubblicare.') : tx('Problemi da risolvere: {0}', report.problems.length)}
      </p>
      {report.problems.length > 0 && <Problems items={report.problems} />}
      {report.warnings.length > 0 && (
        <>
          <h3>{tx('Avvisi')}</h3>
          <Problems items={report.warnings} />
        </>
      )}
      <Numbers
        items={[
          [tx('Carte nuove'), report.cardsToCreate],
          [tx('Testi nuovi'), report.textsToWrite],
          [tx('Set nuovi'), report.setsToCreate],
          [tx('Carte aggiunte ai set'), report.linksToAdd],
          [tx('Pacchetti nuovi'), report.packTypesToCreate],
        ]}
      />
      <div className="bo-scorri">
        <table className="bo-tabella">
          <thead>
            <tr>
              <th scope="col">{tx('Fazione')}</th>
              <th scope="col" className="bo-num">{tx('Aggiunte')}</th>
              <th scope="col" className="bo-num">{tx('Modificate')}</th>
              <th scope="col" className="bo-num">{tx('Invariate')}</th>
              <th scope="col" className="bo-num">{tx('Totale')}</th>
            </tr>
          </thead>
          <tbody>
            {report.factions.map((f) => (
              <tr key={f.faction}>
                <th scope="row">
                  {factionName(f.faction)} {f.reactivates && <Tag>{tx('Torna una versione precedente')}</Tag>}
                </th>
                <td className="bo-num">{f.added}</td>
                <td className="bo-num">{f.changed}</td>
                <td className="bo-num">{f.unchanged}</td>
                <td className="bo-num">{f.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/** Il resoconto di una pubblicazione: per ogni fazione se nasce una versione, e quante cose sono state scritte. */
export function PublishView({ result }: { result: PublishResult }) {
  const outcome = { NEW_SNAPSHOT: tx('Nuova versione'), REACTIVATED: tx('Torna una versione precedente'), UNCHANGED: tx('Invariata') }
  return (
    <div className="bo-rapporto" role="status">
      <p className="bo-esito bo-esito--ok">{tx('Pubblicazione riuscita.')}</p>
      <Numbers
        items={[
          ...result.factions.map((f): [string, ReactNode] => [factionName(f.faction), outcome[f.outcome]]),
          [tx('Carte nuove'), result.cardsCreated],
          [tx('Testi nuovi'), result.textsWritten],
          [tx('Set nuovi'), result.setsCreated],
          [tx('Carte aggiunte ai set'), result.linksAdded],
          [tx('Pacchetti nuovi'), result.packTypesCreated],
        ]}
      />
    </div>
  )
}

/** Conferma: il focus parte da "Annulla", così Invio ed Esc non fanno niente. */
export function Confirm({ title, text, confirm, onConfirm, onCancel, cancel }: { title: string; text: string; confirm: string; onConfirm: () => void; onCancel: () => void; cancel?: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
    dialog?.querySelector<HTMLElement>('button')?.focus()
    return () => opener?.focus?.()
  }, [])
  return (
    <dialog
      ref={dialogRef}
      className="away"
      aria-labelledby={`${id}-t`}
      aria-describedby={`${id}-d`}
      onCancel={(e) => {
        e.preventDefault()
        onCancel()
      }}
    >
      <div className="q-tela q-tela--arco">
        <div className="q-tela__in">
          <h2 id={`${id}-t`}>{title}</h2>
          <p id={`${id}-d`} className="away__lead">{text}</p>
          <div className="away__azioni away__azioni--colonna">
            <Btn main onClick={onCancel}>{cancel ?? tx('Annulla')}</Btn>
            <Btn onClick={onConfirm}>{confirm}</Btn>
          </div>
        </div>
      </div>
    </dialog>
  )
}

/** Chiede conferma quando si esce da una pagina con modifiche non salvate. */
export function UnsavedDialog({ blocker }: { blocker: ReturnType<typeof useUnsaved>['blocker'] }) {
  if (blocker.state !== 'blocked') return null
  return (
    <Confirm
      title={tx('Uscire senza salvare?')}
      text={tx('Le modifiche di questa pagina andranno perse.')}
      cancel={tx('Continua a modificare')}
      confirm={tx('Esci senza salvare')}
      onCancel={() => blocker.reset()}
      onConfirm={() => blocker.proceed()}
    />
  )
}
