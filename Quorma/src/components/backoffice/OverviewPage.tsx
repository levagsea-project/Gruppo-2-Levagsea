import { Link } from 'react-router'
import { STATUS_NAMES, factionName } from '../../data/backoffice'
import type { PageProps } from '../../hooks/useBackoffice'
import { FACTIONS, cardRows, nameOf, setRows } from '../../lib/admin'
import { tx } from '../../lib/i18n'
import { Head, Numbers, Panel, Tag } from './parts'

// Lo stato del catalogo e le cose da sistemare. Tutti i numeri vengono dall'esportazione del backend.
export default function OverviewPage({ cat }: PageProps) {
  const rows = cardRows(cat).filter((r) => r.published)
  const noSet = rows.filter((r) => r.sets.length === 0).length
  const noEnglish = rows.filter((r) => !r.texts.en).length
  const sets = setRows(cat).filter((s) => s.live)
  const todo: { text: string; to: string }[] = []
  if (cat.draft) todo.push({ text: tx('C’è una bozza aperta con {0} elementi.', cat.draft.items.length), to: '/backoffice/bozza' })
  if (noEnglish > 0) todo.push({ text: tx('Carte senza testo inglese: {0}', noEnglish), to: '/backoffice/carte?testo=senza-en' })
  if (noSet > 0) todo.push({ text: tx('Carte in nessun set (quindi in nessun pacchetto): {0}', noSet), to: '/backoffice/carte?set=nessuno' })

  return (
    <>
      <Head title={tx('Panoramica')} lead={tx('Il catalogo com’è ora nel gioco.')} />
      <Panel title={tx('Carte pubblicate')}>
        <Numbers items={[...FACTIONS.map((f): [string, number] => [factionName(f), rows.filter((r) => r.faction === f).length]), [tx('Totale'), rows.length]]} />
      </Panel>
      <Panel title={tx('Da sistemare')}>
        {todo.length === 0 ? (
          <p className="bo-vuoto">{tx('Niente in sospeso.')}</p>
        ) : (
          <ul className="bo-elenco">
            {todo.map((t) => (
              <li key={t.to}><Link to={t.to}>{t.text}</Link></li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={tx('Set')}>
        {sets.length === 0 ? (
          <p className="bo-vuoto">{tx('Nessun set. Creane uno o importa un file di set.')}</p>
        ) : (
          <ul className="bo-elenco">
            {sets.map((s) => (
              <li key={s.code}>
                <Link to={`/backoffice/set/${s.code}`}>{nameOf(s.texts, s.code)}</Link>
                <Tag tone={s.status === 'IN_VENDITA' ? 'petrolio' : 'grigio'}>{STATUS_NAMES[s.status]}</Tag>
                <span>{tx('{0} carte', s.live!.cards)} · {tx('Tipi di pacchetto: {0}', cat.packs.filter((p) => p.set === s.code).length)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  )
}
