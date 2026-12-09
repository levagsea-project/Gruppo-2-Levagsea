import { useEffect, useState } from 'react'
import { tx } from '../../lib/i18n'

// Il mascot dell'Arbitro nella pagina Regole: un sigillo d'argento con il «§», fisso in basso a destra, che apre la chat.
// L'Arbitro non è un personaggio del mondo (assistants/lorekeeper/rules/voice.py): per questo è un sigillo, non un volto.
// Dai 1440px accanto al sigillo c'è il suo nome; sotto solo il sigillo (su telefono sopra le schede in basso).
// La prima volta il sigillo «parla»: un fumetto dice cosa fa. Chiuso o usata la chat, non torna più.

const GREETED_KEY = 'quorma.arbitro.salutato'

function greeted() {
  try {
    return localStorage.getItem(GREETED_KEY) === '1'
  } catch {
    return true // archiviazione vietata: meglio niente fumetto che uno a ogni visita
  }
}

function rememberGreeted() {
  try {
    localStorage.setItem(GREETED_KEY, '1')
  } catch {
    /* resta solo per questa visita */
  }
}

type Props = { open: boolean; onOpen: () => void; /** il giocatore sta per aprire: si può cominciare a scaricare la chat */ onIntent: () => void }

/**
 * Il sigillo dell'Arbitro, fisso in basso a destra nella pagina Regole: apre la chat. La prima volta un fumetto spiega che cosa fa.
 */
export default function ArbitroMascot({ open, onOpen, onIntent }: Props) {
  const [greet, setGreet] = useState(false)

  // il fumetto arriva poco dopo la pagina, non insieme a lei
  useEffect(() => {
    if (greeted()) return
    const id = window.setTimeout(() => setGreet(true), 900)
    return () => window.clearTimeout(id)
  }, [])

  const dismiss = () => {
    setGreet(false)
    rememberGreeted()
  }

  return (
    <div className="arb-mascot" hidden={open}>
      {greet && (
        <div className="q-tela arb-mascot__fumetto" role="status">
          <div className="q-tela__in">
            <p>
              {tx('Dubbi su una regola?')} <b>{tx('Chiedimelo:')}</b> {tx('rispondo con il regolamento alla mano.')}
            </p>
            <button type="button" className="arb-mascot__chiudi" onClick={dismiss} aria-label={tx('Chiudi il messaggio')}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>
      )}
      <button
        type="button"
        className="arb-mascot__apri"
        onPointerEnter={onIntent}
        onPointerDown={onIntent}
        onFocus={onIntent}
        aria-expanded={open}
        aria-label={tx("Chiedi all'Arbitro")}
        onClick={() => {
          dismiss()
          onOpen()
        }}
      >
        <span className="q-btn q-btn--acciaio arb-mascot__nome" aria-hidden="true">
          <span className="q-btn__in">{tx("Chiedi all'Arbitro")}</span>
        </span>
        <span className="arb-mascot__sigillo" aria-hidden="true">
          <span className="arb-mascot__pietra">
            <span>§</span>
          </span>
        </span>
      </button>
    </div>
  )
}
