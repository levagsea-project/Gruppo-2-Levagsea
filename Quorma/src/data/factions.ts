import type { FactionId } from '../types/deck'
import { txAll } from '../lib/i18n'

/** Le due fazioni. I testi della schermata "Nuovo mazzo" vengono da qui. */
export type Faction = {
  id: FactionId
  name: string
  /** illustrazione della fazione (1024×427): Nuovo mazzo, home su telefono (schede larghe) */
  cover: string
  /**
   * la stessa a 640px: copertine dei mazzi (Mazzi, Gioca, Mazzo salvato) e stemmi dei pacchetti, larghi al massimo circa 300px
   */
  coverSmall: string
  /** dove sta il soggetto, per il ritaglio (background-position / object-position) */
  coverFocus: string
  /** colore della fazione: bordo e pila delle scatole dei mazzi */
  tint: string
  /** lo stesso colore, chiaro, per i testi */
  tintText: string

  cards: string
  creatures: string
  spells: string
  subfactions: { name: string; short: string; color: string }[]
}

/** Le due fazioni: nomi, colori, immagini e testi, nella lingua del sito. */
export const factions: Record<FactionId, Faction> = txAll({
  umani: {
    id: 'umani',
    name: 'Resistenza Umana',
    cover: '/images/sfondi/fazione-umana.webp',
    coverSmall: '/images/sfondi/fazione-umana-640.webp',
    coverFocus: '50% 70%', // il falò e i sopravvissuti con le torce
    tint: '#E0874A', // brace
    tintText: '#FFD7B0',
    cards: '32',
    creatures: '20–23',
    spells: '9–12',
    subfactions: [
      { name: 'Gli Adattati', short: 'LO', color: '#d9694a' },
      { name: 'Gli Spezzasigilli', short: 'AF', color: '#9b6ae0' },
      { name: 'I Portanome', short: 'PK', color: '#d8b94a' },
      { name: 'I Segnaterra', short: 'SG', color: '#7cc04a' },
    ],
  },
  artificiali: {
    id: 'artificiali',
    name: 'Potenze Artificiali',
    cover: '/images/sfondi/fazione-ia.webp',
    coverSmall: '/images/sfondi/fazione-ia-640.webp',
    coverFocus: '80% 30%', // il costrutto più vicino, con gli occhi ciano
    tint: '#4AA6AD', // petrolio
    tintText: '#8FD6DB',
    cards: '32',
    creatures: '24–27',
    spells: '5–8',
    subfactions: [
      { name: 'SEKTAC', short: 'SK', color: '#4a7be0' },
      { name: 'MEROZYN', short: 'MZ', color: '#d95aa8' },
      { name: 'EFFRIX', short: 'EF', color: '#e0933a' },
      { name: 'YLMOR', short: 'YL', color: '#3fb89a' },
    ],
  },
})
