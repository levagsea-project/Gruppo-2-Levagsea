import { Link } from 'react-router'
import { STATUS_NAMES, factionName } from '../../data/backoffice'
import type { PageProps } from '../../hooks/useBackoffice'
import { FACTIONS, cardRows, nameOf, setRows } from '../../lib/admin'
import { getGrowth, getPlatform, listContact } from '../../lib/adminOps'
import { tx } from '../../lib/i18n'
import { DayChart, Kpis, LoadState, num, useLoad } from './dash'
import { Head, Panel, Tag } from './parts'

/** La dashboard: come va il gioco (numeri della piattaforma e ultimi 30 giorni), le cose da sistemare e il catalogo. */
export default function OverviewPage({ cat }: PageProps) {
  const platform = useLoad(getPlatform, [])
  const growth = useLoad(() => getGrowth(), [])
  const contact = useLoad(() => listContact('NEW', 0, 1), [])
  const p = platform.data

  const rows = cardRows(cat).filter((r) => r.published)
  const noSet = rows.filter((r) => r.sets.length === 0).length
  const noEnglish = rows.filter((r) => !r.texts.en).length
  const sets = setRows(cat).filter((s) => s.live)
  const todo: { text: string; to: string }[] = []
  const newMessages = contact.data?.total ?? 0
  if (newMessages > 0) todo.push({ text: tx('Messaggi di contatto da gestire: {0}', newMessages), to: '/backoffice/messaggi' })
  if (p && p.tradesPending > 0) todo.push({ text: tx('Scambi in attesa di risposta: {0}', p.tradesPending), to: '/backoffice/supporto' })
  if (cat.draft) todo.push({ text: tx('C’è una bozza aperta con {0} elementi.', cat.draft.items.length), to: '/backoffice/bozza' })
  if (noEnglish > 0) todo.push({ text: tx('Carte senza testo inglese: {0}', noEnglish), to: '/backoffice/carte?testo=senza-en' })
  if (noSet > 0) todo.push({ text: tx('Carte in nessun set (quindi in nessun pacchetto): {0}', noSet), to: '/backoffice/carte?set=nessuno' })

  return (
    <>
      <Head title={tx('Panoramica')} lead={tx('Come va il gioco e cosa c’è da fare.')} />
      <LoadState error={platform.error} loading={platform.loading} empty={!p} onRetry={() => void platform.reload()} />
      {p && (
        <Kpis
          label={tx('Numeri della piattaforma')}
          items={[
            { label: tx('Giocatori'), value: num(p.players), sub: tx('+{0} negli ultimi 7 giorni', num(p.newPlayers7d)) },
            { label: tx('Attivi in 7 giorni'), value: num(p.activePlayers7d), sub: tx('{0} in 30 giorni', num(p.activePlayers30d)) },
            { label: tx('Serie concluse'), value: num(p.seriesFinished), sub: tx('{0} in 7 giorni · {1} giochi', num(p.seriesFinished7d), num(p.gamesPlayed)) },
            { label: tx('Pacchetti comprati'), value: num(p.packsBought), sub: tx('{0} carte nelle collezioni', num(p.cardsOwned)) },
            { label: tx('Scambi accettati'), value: num(p.tradesAccepted), sub: tx('{0} in attesa', num(p.tradesPending)) },
            { label: tx('Account disattivati'), value: num(p.disabledPlayers), tone: p.disabledPlayers > 0 ? 'warn' : undefined },
          ]}
        />
      )}
      <div className="bo-dash bo-dash--principale">
        <Panel title={tx('Ultimi 30 giorni')}>
          <LoadState error={growth.error} loading={growth.loading} empty={!growth.data} onRetry={() => void growth.reload()} />
          {growth.data && (
            <DayChart title={tx('Registrazioni al giorno')} rows={growth.data.days} series={[{ key: 'registrations', label: tx('Registrazioni'), color: 'petrolio' }]} />
          )}
          <Link className="bo-link" to="/backoffice/statistiche">{tx('Tutte le statistiche →')}</Link>
        </Panel>
        <Panel title={tx('Da sistemare')}>
          {todo.length === 0 ? (
            <p className="bo-vuoto">{tx('Niente in sospeso.')}</p>
          ) : (
            <ul className="bo-elenco bo-elenco--fitto">
              {todo.map((t) => (
                <li key={t.to}><Link to={t.to}>{t.text}</Link></li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <div className="bo-dash">
        <Panel title={tx('Carte pubblicate')}>
          <Kpis
            label={tx('Carte pubblicate')}
            items={[...FACTIONS.map((f) => ({ label: factionName(f), value: num(rows.filter((r) => r.faction === f).length) })), { label: tx('Totale'), value: num(rows.length) }]}
          />
          <Link className="bo-link" to="/backoffice/pubblicazioni">{tx('Storico delle pubblicazioni →')}</Link>
        </Panel>
        <Panel title={tx('Set')}>
          {sets.length === 0 ? (
            <p className="bo-vuoto">{tx('Nessun set. Creane uno o importa un file di set.')}</p>
          ) : (
            <ul className="bo-elenco bo-elenco--fitto">
              {sets.map((s) => (
                <li key={s.code}>
                  <Link to={`/backoffice/set/${s.code}`}>{nameOf(s.texts, s.code)}</Link>
                  <Tag tone={s.status === 'IN_VENDITA' ? 'petrolio' : 'grigio'}>{STATUS_NAMES[s.status]}</Tag>
                  <span>{tx('{0} carte', s.live!.cards)} · {tx('Tipi di pacchetto: {0}', cat.packs.filter((pk) => pk.set === s.code).length)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  )
}
