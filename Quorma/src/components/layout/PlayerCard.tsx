import type { Page } from '../../data/navItems'
import { followLink, pagePath } from '../../lib/appPaths'
import { useCurrentPlayer } from '../../data/player'
import { tx } from '../../lib/i18n'
import { formatCredits } from '../../lib/balance'
import { useRating } from '../../lib/series'

// Riquadro del giocatore in basso a sinistra: foto del profilo nell'ogiva e nome di chi ha fatto l'accesso.
type Props = { current: Page; onNavigate: (page: Page) => void }

/** Il giocatore in fondo alla barra laterale: nome, immagine e punteggio. Cliccandolo si apre la pagina Profilo. */
export default function PlayerCard({ current, onNavigate }: Props) {
  const player = useCurrentPlayer()
  const rating = useRating()

  return (
    <a
      href={pagePath('profilo')}
      className="q-profilo"
      title={player.name}
      aria-label={tx('Apri il profilo di {0}', player.name)}
      aria-current={current === 'profilo' || current === 'modifica-profilo' ? 'page' : undefined}
      onClick={(e) => followLink(e, () => onNavigate('profilo'))}
    >
      <span className="q-profilo__in">
        <span className="q-profilo__testa">
          <span className="q-profilo__avatar" aria-hidden="true">
            <span className="q-ogiva">
              <span className="q-ogiva__in">
                <img className="q-profilo__foto" src={player.avatar.thumb} alt="" draggable={false} />
              </span>
            </span>
          </span>
          <span className="q-profilo__dati">
            <span className="q-profilo__nome">{player.name}</span>
            {rating != null && <span className="q-profilo__liv" title={tx('Punteggio della Classificata')}>{tx('Punteggio {0}', formatCredits(rating))}</span>}
          </span>
        </span>
      </span>
    </a>
  )
}
