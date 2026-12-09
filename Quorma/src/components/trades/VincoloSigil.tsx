/**
 * Il simbolo del seme Vincolo (public/images/ui/semi/vincolo.png) ridisegnato in SVG: due esagoni, la croce e il punto.
 * Ogni tratto ha pathLength 1, così il CSS può "disegnarlo" (stroke-dashoffset da 1 a 0) quando un patto si sigilla.
 */
export default function VincoloSigil({ className = '' }: { className?: string }) {
  return (
    <svg className={`sigillo ${className}`} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <path className="sigillo__tratto sigillo__fuori" pathLength={1} d="M50 11 80 28.5v41L50 87 20 69.5v-41Z" />
      <path className="sigillo__tratto sigillo__dentro" pathLength={1} d="M50 23.5 66 33v32l-16 9.5L34 65V33Z" />
      <path className="sigillo__tratto sigillo__croce" pathLength={1} d="M50 4v91" />
      <path className="sigillo__tratto sigillo__croce" pathLength={1} d="M10 49h80" />
      <circle className="sigillo__cuore" cx="50" cy="49" r="5.5" />
    </svg>
  )
}
