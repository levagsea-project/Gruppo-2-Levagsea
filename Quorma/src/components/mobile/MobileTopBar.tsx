import { APP_BASE, followLink } from '../../lib/appPaths'
import { currencies, useCurrentPlayer } from '../../data/player'
import { useBalance } from '../../lib/balance'
import { tx } from '../../lib/i18n'
import { FriendsIcon } from '../layout/FriendsDrawer'

// Saldo di una valuta: un trattino finché non è noto.
const show = (c: { value: string | null; soon?: boolean }) => (c.soon ? tx('in arrivo') : c.value ?? '—')
const speak = (c: { label: string; value: string | null; soon?: boolean }) => `${c.label}: ${c.soon ? tx('in arrivo') : c.value ?? tx('saldo non disponibile')}`

/** Quando la barra mostra il saldo: always (Negozio), known (solo se il saldo è noto), never (Home). */
export type BalanceMode = 'always' | 'known' | 'never'

type Props = { onHome: () => void; onProfile: () => void; onFriends: () => void; friendRequests: number; balanceMode: BalanceMode }

/** Barra in alto su telefono: logo, valute (come CurrencyBar), avatar del giocatore. */
export default function MobileTopBar({ onHome, onProfile, onFriends, friendRequests, balanceMode }: Props) {
  const credits = useBalance()
  const [v1, v2] = currencies(credits)
  const player = useCurrentPlayer()
  const showBalance = balanceMode === 'always' || (balanceMode === 'known' && credits !== null)

  return (
    <header className="mb-top">
      <a
        className="mb-logo"
        href={APP_BASE}
        aria-label="Quorma – Home"
        onClick={(e) => followLink(e, onHome)}
      >
        <img src="/images/ui/logo-quorma.webp" srcSet="/images/ui/logo-quorma-320.webp 320w, /images/ui/logo-quorma.webp 640w" sizes="104px" alt="Quorma" width={640} height={179} />
      </a>
      {showBalance && (
        <div className="mb-valute" role="group" aria-label={`${speak(v1)} · ${speak(v2)}`}>
          <span aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--silver-100)" strokeWidth="1.8">
              <circle cx="12" cy="12" r="9" />
              <circle cx="12" cy="12" r="4.5" />
            </svg>
            <span className={v1.soon ? 'mb-valute__presto' : undefined}>{show(v1)}</span>
          </span>
          <span aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="rgba(74,166,173,0.25)" stroke="var(--petrol-500)" strokeWidth="1.8" strokeLinejoin="round">
              <path d="M12 2 21 12l-9 10-9-10z" />
            </svg>
            {show(v2)}
          </span>
        </div>
      )}
      <button type="button" className="mb-amici" aria-label={friendRequests > 0 ? (friendRequests === 1 ? tx('Amici: 1 richiesta in attesa') : tx('Amici: {0} richieste in attesa', friendRequests)) : tx('Amici')} onClick={onFriends}>
        <FriendsIcon />
        {friendRequests > 0 && <b aria-hidden="true">{friendRequests}</b>}
      </button>
      <button type="button" className="mb-avatar" aria-label={tx('Profilo di {0}', player.name)} onClick={onProfile}>
        <span className="q-ogiva">
          <span className="q-ogiva__in">
            <img className="mb-avatar__foto" src={player.avatar.thumb} alt="" draggable={false} />
          </span>
        </span>
      </button>
    </header>
  )
}
