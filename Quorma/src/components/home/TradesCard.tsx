import InfoCard, { CardButton } from './InfoCard'
import { tx } from '../../lib/i18n'

// Porta alla pagina Scambi. Niente numeri: il backend non ha ancora gli scambi (lib/trades.ts), meglio nessun dato che uno inventato.
export default function TradesCard({ onOpen }: { onOpen: () => void }) {
  return (
    <InfoCard seed="vincolo" title={tx('Scambi')} meta="" lead={tx('Scambi tra giocatori')}>
      <p className="info-card-body">{tx('Scambia i doppioni con altri giocatori e completa la tua collezione.')}</p>
      <CardButton onClick={onOpen}>{tx('Vai agli scambi')}</CardButton>
    </InfoCard>
  )
}
