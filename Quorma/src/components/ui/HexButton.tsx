// Bottone con le punte laterali (esagono allungato). Tre varianti di colore.
type Props = {
  children: string
  variant?: 'dark' | 'light' | 'primary'
  icon?: string
  onClick?: () => void
  disabled?: boolean
  /** spiega perché il bottone è disattivato */
  title?: string
}

/** Pulsante con le punte laterali (esagono allungato), in tre varianti di colore. */
export default function HexButton({ children, variant = 'dark', icon, onClick, disabled, title }: Props) {
  return (
    <button className={`hex-btn hex-${variant}`} onClick={onClick} disabled={disabled} title={title}>
      <span className="hex-inner">
        {icon && <span className="hex-icon">{icon}</span>}
        {children}
      </span>
    </button>
  )
}
