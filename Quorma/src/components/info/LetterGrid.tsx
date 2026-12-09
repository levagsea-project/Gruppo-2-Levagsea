import { glossaryLetters } from '../../data/info'
import { tx } from '../../lib/i18n'

/** La voce «tutte le lettere» della griglia del glossario. */
export const ALL_LETTERS = '·'

type Props = {
  /** lettere con almeno un termine; le altre sono spente */
  available: Set<string>
  /** lettera scelta, oppure ALL_LETTERS */
  active: string
  onPick: (letter: string) => void
}

/** Griglia delle lettere del glossario. Il primo quadrato, largo due, è «Tutte». */
export default function LetterGrid({ available, active, onPick }: Props) {
  return (
    <div className="info-list">
      <span className="info-list-title" id="lettere-titolo">{tx('Lettere')}</span>
      <div className="letter-grid" role="group" aria-labelledby="lettere-titolo">
        {[ALL_LETTERS, ...glossaryLetters].map((letter) => {
          const enabled = letter === ALL_LETTERS || available.has(letter)
          return (
            <button
              key={letter}
              type="button"
              className={letter === ALL_LETTERS ? 'letter-cell letter-cell--tutte' : 'letter-cell'}
              disabled={!enabled}
              aria-pressed={letter === active}
              aria-label={letter === ALL_LETTERS ? tx('Tutte le lettere') : tx('Lettera {0}', letter)}
              onClick={() => onPick(letter)}
            >
              {letter === ALL_LETTERS ? tx('Tutte') : letter}
            </button>
          )
        })}
      </div>
    </div>
  )
}
