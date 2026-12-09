import { navItems } from '../../data/navItems'
import type { Page } from '../../data/navItems'
import NavItem from './NavItem'
import { tx } from '../../lib/i18n'

type Props = {
  /** pagina aperta ora */
  current: Page
  onNavigate: (page: Page) => void
  /** sfide ricevute in attesa: braci sulla voce Sfide */
  challengeAlert?: string
  /** buste da aprire: braci sulla voce Buste */
  packAlert?: string
  /** proposte di scambio ricevute in attesa: braci sulla voce Scambi */
  tradeAlert?: string
}

/** Lista di tutte le voci del menu. */
export default function NavMenu({ current, onNavigate, challengeAlert, packAlert, tradeAlert }: Props) {
  // Nuovo mazzo, editor e mazzo salvato fanno parte di Mazzi; l'apertura delle buste fa parte di Buste.
  const section =
    current === 'nuovo-mazzo' || current === 'editor-mazzo' || current === 'mazzo-salvato'
      ? 'mazzi'
      : current === 'apertura'
        ? 'buste'
        : current

  return (
    <nav aria-label={tx('Navigazione principale')}>
      <ul className="q-navata__menu">
        {navItems.map((item) => (
          <NavItem
            key={item.label}
            {...item}
            alert={item.page === 'sfide' ? challengeAlert : item.page === 'buste' ? packAlert : item.page === 'scambi' ? tradeAlert : item.alert}
            active={item.page === section}
            onClick={() => item.page && onNavigate(item.page)}
          />
        ))}
      </ul>
    </nav>
  )
}
