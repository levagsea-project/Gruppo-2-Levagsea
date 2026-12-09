import { tx, txAll } from '../../lib/i18n'
/** Le schede del profilo. */
export type Tab = 'panoramica' | 'partite' | 'carte' | 'impostazioni'
/** Le schede del profilo con etichetta e sottotitolo (il sottotitolo vuoto diventa il nome del giocatore). */
export const tabs: { id: Tab; label: string; subtitle: string }[] = txAll([
  { id: 'panoramica', label: 'Panoramica', subtitle: '' }, // il sottotitolo è il nome del giocatore
  { id: 'partite', label: 'Partite', subtitle: 'STORICO DELLE PARTITE' },
  { id: 'carte', label: 'Carte', subtitle: 'STATISTICHE DELLE CARTE' },
  { id: 'impostazioni', label: 'Impostazioni', subtitle: 'IMPOSTAZIONI' },
])

type Props = { current: Tab; onChange: (tab: Tab) => void }

/** Le schede in alto: Panoramica, Partite, Carte, Impostazioni. */
export default function ProfileTabs({ current, onChange }: Props) {
  return (
    <div className="pf-tabs" role="tablist" aria-label={tx('Sezioni del profilo')}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          className="pf-tab"
          aria-selected={t.id === current}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
