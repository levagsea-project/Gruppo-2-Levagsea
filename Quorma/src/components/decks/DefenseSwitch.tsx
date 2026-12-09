import { useState } from 'react'
import { GENERIC } from '../../lib/api'
import { tx } from '../../lib/i18n'
import { onRadioKeyDown } from '../../lib/radioKeys'
import type { Deck } from '../../types/deck'
import '../../styles/play.css' // gli stili della bilancia (play-bilancia): la pagina Gioca si carica a parte, aprendo Mazzi per prima mancavano

type Props = {
  deck: Pick<Deck, 'id' | 'name' | 'faction' | 'defense' | 'outdated' | 'cards' | 'maxCards'>
  /** tutti i mazzi: dicono chi difende ora e chi può prendere il posto */
  decks: Deck[]
  onSetDefense: (id: string) => Promise<void>
  disabled?: boolean
}

/**
 * Interruttore Attacco / Difesa di un mazzo, con la bilancia della pagina Gioca ("Prima partita con"). Ogni fazione ha un solo mazzo di difesa e il backend sa solo nominarne uno
 * (POST /decks/{id}/defense): passando in difesa, il mazzo prende il posto di quello attuale; tornando in attacco, si sceglie chi lo sostituisce.
 * Va montato con key={deck.id}: messaggi e scelta aperta valgono solo per quel mazzo.
 */
export default function DefenseSwitch({ deck, decks, onSetDefense, disabled = false }: Props) {
  const [busy, setBusy] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const usable = !deck.outdated && deck.cards >= deck.maxCards
  const mates = decks.filter((d) => d.faction === deck.faction && d.id !== deck.id)
  const current = mates.find((d) => d.defense)
  const substitutes = mates.filter((d) => !d.outdated && d.cards >= d.maxCards)
  // Premuto quando non può cambiare, dice perché: senza, il pannello resta senza frasi.
  const locked = deck.defense ? substitutes.length === 0 : !usable

  async function choose(id: string, done: string) {
    if (busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await onSetDefense(id)
      setChoosing(false)
      setMessage(done)
    } catch (err) {
      setError(err instanceof Error ? err.message : GENERIC)
    } finally {
      setBusy(false)
    }
  }

  function pick(defense: boolean) {
    if (busy || disabled) return
    setMessage('')
    setError('')
    if (defense === deck.defense) return setChoosing(false)
    if (locked) {
      setError(deck.defense
        ? tx('Per passarlo in attacco ti serve un altro mazzo valido di questa fazione, che prenda il suo posto.')
        : tx('Solo un mazzo valido può andare in difesa.'))
    } else if (deck.defense) setChoosing(true)
    else void choose(deck.id, current ? tx('Ora è in difesa. «{0}» è passato in attacco.', current.name) : tx('Ora è in difesa.'))
  }

  return (
    <div className="mazzo-ruolo" aria-busy={busy}>
      <div role="radiogroup" aria-label={tx('Attacco o difesa')} className="play-bilancia" data-lato={deck.defense ? 'destra' : 'sinistra'} onKeyDown={onRadioKeyDown}>
        {[false, true].map((defense) => (
          <button
            key={String(defense)}
            type="button"
            role="radio"
            aria-checked={deck.defense === defense}
            tabIndex={deck.defense === defense ? 0 : -1}
            className="play-bilancia__lato"
            onClick={() => pick(defense)}
          >
            {defense ? tx('Difesa') : tx('Attacco')}
          </button>
        ))}
        <span className="play-bilancia__asta" aria-hidden="true">
          <span className="play-bilancia__rombo" />
        </span>
      </div>

      {deck.defense && choosing && (
        <div className="mazzo-ruolo__scelta" role="group" aria-label={tx('Chi va in difesa al suo posto?')}>
          <b>{tx('Chi va in difesa al suo posto?')}</b>
          {substitutes.map((d) => (
            <button key={d.id} type="button" aria-disabled={busy} onClick={() => void choose(d.id, tx('Ora è in attacco. In difesa c’è «{0}».', d.name))}>
              {d.name}
            </button>
          ))}
          <button type="button" className="mazzo-ruolo__annulla" onClick={() => setChoosing(false)}>{tx('Annulla')}</button>
        </div>
      )}

      <p role="status" className="sr-only">{message}</p>
      {error && <p className="m-regola m-regola--errore" role="alert">{error}</p>}
    </div>
  )
}
