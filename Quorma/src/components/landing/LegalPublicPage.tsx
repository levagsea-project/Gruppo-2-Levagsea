import { useLayoutEffect } from 'react'
import { LAST_UPDATE, legalPages, sectionAnchor } from '../../data/info'
import { initLang, tx, useLang } from '../../lib/i18n'
import InfoSections from '../info/InfoSections'
import LandingFooter from './LandingFooter'
import LandingHeader from './LandingHeader'
import '../../styles/landing/quorma-ds.css'
import '../../styles/landing/landing.css'
import '../../styles/info.css' // testo delle sezioni, come nelle pagine legali dentro l'app
import '../../styles/legal.css'

/** Una delle pagine legali: privacy, cookie o termini. */
export type LegalKind = keyof typeof legalPages

/**
 * Termini, Privacy e Cookie per chi non ha ancora un account: le stesse pagine dell'app (testi in data/info.ts),
 * raggiungibili senza accesso, perché la registrazione chiede di accettarle prima di entrare.
 * Cornice della landing (barra in alto e piè di pagina) e il testo in una colonna leggibile, con l'indice delle sezioni.
 */
export default function LegalPublicPage({ kind }: { kind: LegalKind }) {
  useLang()
  useLayoutEffect(initLang, []) // l'HTML pre-generato è in inglese: collegato quello, si passa alla lingua salvata
  const { title, subtitle, sections } = legalPages[kind]

  return (
    <div className="l-page legale">
      <a className="l-skip" href="#contenuto">{tx('Vai al contenuto')}</a>
      <LandingHeader home={false} />
      <main id="contenuto" className="l-wrap legale__corpo">
        <header className="legale__testa">
          <p className="legale__sopra">{subtitle}</p>
          <h1>{title}</h1>
          <p className="legale__data">{tx(LAST_UPDATE)}</p>
        </header>
        <nav className="legale__indice" aria-label={tx('In questa pagina')}>
          <h2>{tx('In questa pagina')}</h2>
          <ol>
            {sections.map((s) => (
              <li key={s.id}>
                <a href={`#${sectionAnchor(s.id)}`}>{s.title}</a>
              </li>
            ))}
          </ol>
        </nav>
        <article className="legale__testo">
          {/* nelle pagine legali non ci sono collegamenti ad altre pagine dell'app */}
          <InfoSections sections={sections} onNavigate={() => {}} />
        </article>
      </main>
      <LandingFooter home={false} />
    </div>
  )
}
