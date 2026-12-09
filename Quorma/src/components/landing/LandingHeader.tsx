import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { sections } from '../../data/landing'
import { tx } from '../../lib/i18n'

/**
 * Barra fissa in alto: logo, sezioni della pagina, accesso e registrazione.
 * Il link della sezione che si sta leggendo resta acceso, con la riga azzurra sotto (design: Landing-Quorma).
 * Fuori dalla landing (pagine legali, home={false}) logo e sezioni riportano alla landing.
 */
export default function LandingHeader({ home = true }: { home?: boolean }) {
  const [current, setCurrent] = useState('')

  useEffect(() => {
    if (!('IntersectionObserver' in window)) return
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio > 0.3) setCurrent(e.target.id)
          else if (!e.isIntersecting) setCurrent((c) => (c === e.target.id ? '' : c))
        }
      },
      { threshold: [0, 0.3, 0.6] },
    )
    for (const s of sections) {
      const el = document.getElementById(s.id)
      if (el) io.observe(el)
    }
    return () => io.disconnect()
  }, [])

  return (
    <header className="l-bar">
      <div className="l-wrap">
        <a href={home ? '#top' : '/'} className="l-bar__logo" aria-label={home ? tx('QUORMA, torna all\'inizio') : tx('QUORMA, vai alla pagina iniziale')}>
          <img src="/images/ui/logo-quorma.webp" srcSet="/images/ui/logo-quorma-320.webp 320w, /images/ui/logo-quorma.webp 640w" sizes="150px" alt="" width={640} height={179} />
        </a>
        <nav aria-label={tx('Sezioni')}>
          {sections.map((s) => (
            <a key={s.id} href={`${home ? '' : '/'}#${s.id}`} className="l-link" aria-current={current === s.id ? 'location' : undefined}>{s.label}</a>
          ))}
        </nav>
        <div className="l-bar__azioni">
          <Link to="/accedi" preventScrollReset className="q-btn q-btn--acciaio">
            <span className="q-btn__in">{tx('Accedi')}</span>
          </Link>
          <Link to="/registrati" preventScrollReset className="q-btn q-btn--argento l-bar__registrati">
            <span className="q-btn__in">{tx('Registrati')}</span>
          </Link>
        </div>
      </div>
    </header>
  )
}
