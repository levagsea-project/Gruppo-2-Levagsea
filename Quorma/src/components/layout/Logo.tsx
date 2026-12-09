import { APP_BASE, followLink } from '../../lib/appPaths'

/** Logo in cima alla barra laterale: riporta alla Home, come il logo della barra in alto su telefono. */
export default function Logo({ onHome }: { onHome: () => void }) {
  return (
    <a
      className="q-navata__logo"
      href={APP_BASE}
      aria-label="Quorma – Home"
      onClick={(e) => followLink(e, onHome)}
    >
      <img src="/images/ui/logo-quorma.webp" srcSet="/images/ui/logo-quorma-320.webp 320w, /images/ui/logo-quorma.webp 640w" sizes="180px" alt="Quorma" width={640} height={179} />
    </a>
  )
}
