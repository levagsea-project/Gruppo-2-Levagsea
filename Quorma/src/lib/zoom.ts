// Lo zoom della pagina sugli schermi grandi (index.css). getBoundingClientRect, clientX e innerWidth danno pixel dello
// schermo, mentre left, top e width di un elemento sono pixel della pagina: chi passa dagli uni agli altri divide per questo.

/** Il fattore di zoom della pagina: 1 fino a 1920 px, di più sugli schermi grandi. */
export function uiZoom(): number {
  if (typeof document === 'undefined') return 1
  const z = Number.parseFloat(getComputedStyle(document.documentElement).zoom)
  return Number.isFinite(z) && z > 0 ? z : 1
}
