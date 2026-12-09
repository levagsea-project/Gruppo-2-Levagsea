import { infoLinks } from '../../data/navItems'
import type { Page } from '../../data/navItems'
import SideList from './SideList'
import { tx } from '../../lib/i18n'

type Props = { current: Page; onNavigate: (page: Page) => void }

/** Sotto-menu "INFORMAZIONI": le 7 pagine, quella aperta è evidenziata. */
export default function InfoMenu({ current, onNavigate }: Props) {
  return (
    <SideList
      title={tx('Informazioni')}
      items={infoLinks.map((link) => ({ label: link.label }))}
      active={infoLinks.findIndex((link) => link.page === current)}
      onSelect={(i) => onNavigate(infoLinks[i].page)}
    />
  )
}
