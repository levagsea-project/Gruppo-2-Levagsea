import { Link } from 'react-router'
import { sections } from '../../data/landing'
import { tx } from '../../lib/i18n'

/**
 * Piè di pagina: le sezioni della landing e le pagine legali pubbliche (/termini, /privacy, /cookie).
 * Le altre pagine informative (Chi siamo, FAQ, Contatti) stanno dentro l'app.
 * Fuori dalla landing (home={false}) i link alle sezioni riportano alla landing.
 */
export default function LandingFooter({ home = true }: { home?: boolean }) {
  return (
    <footer className="l-foot">
      <div className="l-wrap">
        <div>
          <img src="/images/ui/logo-quorma.webp" srcSet="/images/ui/logo-quorma-320.webp 320w, /images/ui/logo-quorma.webp 640w" sizes="130px" alt="QUORMA" width={640} height={179} loading="lazy" />
          <small>{tx('© 2026 QUORMA · Un gioco di LEVAGSEA')}</small>
        </div>
        <div className="l-foot__link">
          <nav aria-label={tx('Sezioni della pagina')}>
            {sections.map((s) => <a key={s.id} href={`${home ? '' : '/'}#${s.id}`}>{s.label}</a>)}
          </nav>
          <nav aria-label={tx('Informazioni legali')}>
            <Link to="/termini">{tx('Termini')}</Link>
            <Link to="/privacy">{tx('Privacy')}</Link>
            <Link to="/cookie">{tx('Cookie')}</Link>
          </nav>
        </div>
      </div>
    </footer>
  )
}
