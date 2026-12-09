import { useEffect, useState } from 'react'
import { currencies } from '../../data/player'
import { getSession } from '../../lib/auth'
import { useBalance } from '../../lib/balance'
import { useFriendsButton } from '../../lib/friendsButton'
import { tx } from '../../lib/i18n'
import { FriendsIcon } from './FriendsDrawer'

// Icone delle due valute: anello per i Nuclei, rombo petrolio per le Schegge.
const ICONS = [
  <svg key="v1" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--silver-100)" strokeWidth="1.6">
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="4.5" />
  </svg>,
  <svg key="v2" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="rgba(74,166,173,0.25)" stroke="var(--petrol-500)" strokeWidth="1.6" strokeLinejoin="round">
    <path d="M12 2 21 12l-9 10-9-10z" />
  </svg>,
]

/**
 * Le due valute in alto a destra, nel riquadro a guglia del design system.
 * Le Schegge mostrano il saldo letto dal backend (lib/balance.ts). Se la lettura non riesce
 * la barra si vede solo dove serve per comprare (always, nel Negozio), con un trattino al posto del numero.
 * Accanto alle valute c'è il pulsante Amici; money={false} lo mostra da solo, nelle pagine senza valute.
 */
export default function CurrencyBar({ always = false, money = true }: { always?: boolean; money?: boolean }) {
  const credits = useBalance()
  const showMoney = money && (credits !== null || always)
  return (
    <div className="currency-bar">
      {showMoney && (
    <div className="currency-bar__valute q-tela q-tela--guglia">
      <div className="q-tela__in">
        {currencies(credits).map((c, i) => (
          <div className="q-valore" key={c.label} title={c.soon ? tx('{0}: non ancora in gioco', c.label) : c.value === null ? tx('{0}: saldo non disponibile', c.label) : tx('{0}: saldo attuale', c.label)}>
            {ICONS[i]}
            <span className="q-valore__testo">
              <span className="q-valore__etichetta">{c.label}</span>
              {c.soon ? (
                <span className="q-valore__numero q-valore__numero--presto">{tx('in arrivo')}</span>
              ) : c.value === null ? (
                <span className="q-valore__numero q-valore__numero--vuoto">
                  <span aria-hidden="true">—</span>
                  <span className="sr-only">{tx('saldo non disponibile')}</span>
                </span>
              ) : (
                <span className="q-valore__numero">{c.value}</span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
      )}
      <FriendsButton />
    </div>
  )
}

// Il telo si srotola solo la prima volta dopo l'accesso: in localStorage resta un'impronta della sessione per cui
// l'ha già fatto. Un'impronta e non il token: una seconda copia del token sarebbe solo un rischio in più.
const UNROLLED_KEY = 'quorma.amici.srotolato'
let unrolledThisLoad = false

function sessionMark(token: string) {
  let h = 0x811c9dc5 // FNV-1a a 32 bit: basta a distinguere una sessione dall'altra
  for (let i = 0; i < token.length; i++) h = Math.imul(h ^ token.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(36)
}

function firstUnroll() {
  const token = getSession()?.token
  if (!token || unrolledThisLoad) return false
  try {
    return localStorage.getItem(UNROLLED_KEY) !== sessionMark(token)
  } catch {
    return false
  }
}

function FriendsButton() {
  const { requests, open, onOpen } = useFriendsButton()
  const [unroll] = useState(firstUnroll)
  useEffect(() => {
    if (!unroll) return
    unrolledThisLoad = true
    try {
      const token = getSession()?.token
      if (token) localStorage.setItem(UNROLLED_KEY, sessionMark(token))
    } catch {
      // senza localStorage si srotola a ogni caricamento: nessun danno
    }
  }, [unroll])
  return (
    <button
      type="button"
      className="amici-pulsante"
      data-pending={requests > 0 || undefined}
      aria-expanded={open}
      aria-label={requests > 0 ? (requests === 1 ? tx('Amici: 1 richiesta in attesa') : tx('Amici: {0} richieste in attesa', requests)) : tx('Amici')}
      onClick={onOpen}
    >
      <span className={`amici-pulsante__telo${unroll ? ' amici-pulsante__telo--srotola' : ''}`}>
        <span className="amici-pulsante__in" aria-hidden="true">
          <span className="amici-pulsante__nome">{tx('Amici')}</span>
          <FriendsIcon />
          {requests > 0 && <span className="amici-pulsante__stato">{requests === 1 ? tx('1 richiesta') : tx('{0} richieste', requests)}</span>}
        </span>
      </span>
      <span className="amici-pulsante__asta" aria-hidden="true" />
    </button>
  )
}
