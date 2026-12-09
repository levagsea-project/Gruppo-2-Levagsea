// Le voci del menu laterale. Per cambiare il menu basta modificare questa lista.
import type { NavIconName } from '../components/layout/NavIcon'
import { txAll } from '../lib/i18n'

/** Tutte le pagine che esistono nell'app. Aggiungi qui il nome di una nuova pagina. */
export type Page =
  | 'home' | 'gioca' | 'mazzi' | 'nuovo-mazzo' | 'editor-mazzo' | 'mazzo-salvato' | 'regole'
  | 'chi-siamo' | 'faq' | 'glossario' | 'contatti' | 'privacy' | 'cookie' | 'termini' // pagine "Informazioni"
  | 'sfide' | 'collezione' | 'buste' | 'apertura' | 'negozio' | 'scambi' // buste = scelta delle buste da aprire, apertura = rivelazione
  | 'profilo' | 'modifica-profilo' // si apre dal riquadro del giocatore
  | 'altro' // 'altro' esiste solo su telefono

/** Una voce del menu: etichetta, icona, pagina e, se serve, il segnale («braci») di qualcosa da guardare. */
export type NavItemData = {
  label: string
  /** icona dentro l'ogiva (components/layout/NavIcon.tsx) */
  icon: NavIconName
  /** pagina a cui porta. Se manca, la voce è attenuata e non cliccabile */
  page?: Page
  /** "braci" arancioni: c'è una novità vera (dal backend). Il testo è letto dagli screen reader */
  alert?: string
}

/** Le voci del menu dell'area di gioco, nell'ordine della barra laterale. */
export const navItems: NavItemData[] = txAll([
  { label: 'Home', icon: 'home', page: 'home' },
  { label: 'Gioca', icon: 'gioca', page: 'gioca' },
  { label: 'Sfide', icon: 'sfide', page: 'sfide' },
  { label: 'Collezione', icon: 'collezione', page: 'collezione' },
  { label: 'Pacchetti', icon: 'buste', page: 'buste' }, // scelta dei pacchetti da aprire (pagina 'buste' nel codice); le braci si accendono se ce ne sono
  { label: 'Mazzi', icon: 'mazzi', page: 'mazzi' },
  { label: 'Scambi', icon: 'scambi', page: 'scambi' }, // amici e scambi: gli endpoint arrivano dal backend (lib/trades.ts)
  { label: 'Negozio', icon: 'negozio', page: 'negozio' },
  { label: 'Regole', icon: 'regole', page: 'regole' },
])

/** Link del footer e del sotto-menu "Informazioni": ognuno porta a una pagina. */
export type InfoLink = { label: string; page: Page }

/** I collegamenti del piè di pagina: pagine informative e legali. */
export const footerLinks: { info: InfoLink[]; legal: InfoLink[] } = txAll({
  info: [
    { label: 'Chi siamo', page: 'chi-siamo' },
    { label: 'FAQ', page: 'faq' },
    { label: 'Glossario', page: 'glossario' },
    { label: 'Contatti', page: 'contatti' },
  ],
  legal: [
    { label: 'Privacy', page: 'privacy' },
    { label: 'Cookie', page: 'cookie' },
    { label: 'Termini', page: 'termini' },
  ],
})

/** Tutte e 7 insieme, nell'ordine del sotto-menu "Informazioni". */
export const infoLinks: InfoLink[] = [...footerLinks.info, ...footerLinks.legal]
