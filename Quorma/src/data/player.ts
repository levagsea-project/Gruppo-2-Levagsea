import { formatCredits } from '../lib/balance'
import { profileView, useProfileVersion } from '../lib/profile'
import { findAvatar } from './avatars'
import { tx } from '../lib/i18n'

// Il giocatore: nome e immagine vengono dal profilo del backend (lib/profile.ts). Livello ed esperienza non
// esistono ancora, quindi non li mostriamo come se fossero veri (PRODUCT.md, principio 4).

/** Iniziali per l'avatar: "mario_rossi" → "MR", "Lupo" → "LU". */
function initialsOf(name: string) {
  const parts = name.split(/[\s_.-]+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)
  return letters.toUpperCase()
}

/** Il giocatore che ha fatto l'accesso: nome e immagine scelti in "Modifica profilo", altrimenti il nome dell'account. */
export function currentPlayer() {
  const view = profileView()
  const name = view.name || tx('Giocatore')
  return { name, initials: initialsOf(name), avatar: findAvatar(view.avatar) }
}

/** Come currentPlayer, ma il componente si ridisegna quando il profilo arriva dal backend o cambia. */
export function useCurrentPlayer() {
  useProfileVersion()
  return currentPlayer()
}

// Le due valute (nomi provvisori). I crediti del backend sono la Valuta 2; la Valuta 1 non esiste ancora (soon: «in arrivo»).
// value null = saldo non letto (trattino).
export const currencies = (credits: number | null): { label: string; value: string | null; soon?: boolean }[] => [
  { label: tx('Valuta 1'), value: null, soon: true },
  { label: tx('Valuta 2'), value: credits === null ? null : formatCredits(credits) },
]
