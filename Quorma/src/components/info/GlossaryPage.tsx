import { useState } from 'react'
import type { Page } from '../../data/navItems'
import { glossary } from '../../data/info'
import InfoPage from './InfoPage'
import LetterGrid, { ALL_LETTERS } from './LetterGrid'
import SearchBox from './SearchBox'
import { tx, locale } from '../../lib/i18n'

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const initial = (term: string) => term[0].toUpperCase()

/** Glossario: lettere a sinistra, ricerca e termini con definizione e rimando al regolamento. */
export default function GlossaryPage({ onNavigate }: { onNavigate: (page: Page) => void }) {
  const [letter, setLetter] = useState(ALL_LETTERS)
  const [query, setQuery] = useState('')

  const available = new Set(glossary.map((g) => initial(g.term)))
  const q = fold(query.trim())
  const shown = [...glossary].sort((a, b) => a.term.localeCompare(b.term, locale())).filter((g) => (letter === ALL_LETTERS || initial(g.term) === letter) && (!q || fold(g.term + ' ' + g.text).includes(q)))

  return (
    <InfoPage
      page="glossario"
      title={tx('GLOSSARIO')}
      subtitle={tx('I TERMINI DEL GIOCO')}
      sideTop={<LetterGrid available={available} active={letter} onPick={setLetter} />}
      sideLabel={letter === ALL_LETTERS ? tx('Scegli una lettera') : tx('Lettera {0}', letter)}
      onNavigate={onNavigate}
    >
      <SearchBox value={query} onChange={setQuery} placeholder={tx('Cerca un termine')} label={tx('Cerca nel glossario')} />
      <p className="info-conteggio" aria-live="polite">
        {shown.length === 1 ? tx('1 termine') : tx('{0} termini', shown.length)}
      </p>
      <dl className="info-voci">
        {shown.map((g, i) => (
          // la lettera apre il gruppo: sui termini seguenti con la stessa iniziale non si ripete
          <div key={g.term} className={i > 0 && initial(shown[i - 1].term) === initial(g.term) ? 'info-voce info-voce--segue' : 'info-voce'}>
            <span className="info-voce__ini" aria-hidden="true">{initial(g.term)}</span>
            <dt>{g.term}</dt>
            <dd>
              <p>{g.text}</p>
              {g.rules && (
                <button type="button" className="info-voce__link" onClick={() => onNavigate('regole')}>
                  {tx('Vedi nelle Regole · {0}', g.rules)}
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {shown.length === 0 && <p className="info-vuoto">{tx('Nessun termine trovato. Prova con un’altra parola o scegli «Tutte» per vederli tutti.')}</p>}
    </InfoPage>
  )
}
