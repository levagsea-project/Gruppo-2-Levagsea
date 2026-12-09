// Le immagini del profilo: la lista è un file condiviso col backend, QUORMA-backend-engine/data/profile/avatars.json,
// letto qui al build e dal backend all'avvio (GET /avatars, controllo di PUT /me/profile). Il primo è quello di base.
// Per aggiungerne una: l'immagine in public/avatars/<codice>.webp, il codice nel file e le etichette avatar.<codice>
// in data/labels/it.json ed en.json. Nessuna delle due parti cambia codice.
// Accanto all'immagine serve anche la miniatura <codice>-160.webp (larga 160px): la usano barra, scelta e schede piccole.
import shared from '../../../QUORMA-backend-engine/data/profile/avatars.json'
import { translate } from '../lib/api'

/** Un'immagine del profilo: id, nome nella lingua del sito, immagine grande e miniatura. */
export type AvatarOption = { id: string; name: string; image: string; thumb: string }

/** Le immagini del profilo che il giocatore può scegliere (le stesse che accetta il backend). */
export const avatars: AvatarOption[] = shared.avatars.map((id) => ({
  id,
  get name() {
    return translate(`avatar.${id}`) // segue la lingua del sito
  },
  image: `/avatars/${id}.webp`,
  thumb: `/avatars/${id}-160.webp`, // per i ritratti piccoli (fino a circa 80px)
}))

// Le immagini di prima: chi ne aveva scelta una nel browser riceve il ritratto che la sostituisce.
const REPLACED: Record<string, string> = {
  arbitro: 'atona',
  cattedrale: 'sereno',
  colosso: 'ordito',
  torcia: 'brigida',
  viandante: 'elio',
  rovine: 'berenice',
}

/** L'immagine con questo id, oppure la prima se non esiste. */
export const findAvatar = (id?: string) => {
  const current = id ? (REPLACED[id] ?? id) : id
  return avatars.find((a) => a.id === current) ?? avatars[0]
}
