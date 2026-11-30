import type { FormEvent } from 'react'
import type { Page } from '../../data/navItems'
import { contactTabs } from '../../data/info'
import InfoPage from './InfoPage'
import { InfoLink } from './InfoSections'
import { tx } from '../../lib/i18n'

// Colonna a sinistra: dove trovare le risposte, visto che scrivere non è possibile.
function WhereToLook({ onNavigate }: { onNavigate: (page: Page) => void }) {
  return (
    <div className="info-list">
      <span className="info-list-title">{tx('Dove trovare risposte')}</span>
      <p className="info-hint">
        {tx('Consulta le')}{' '}<InfoLink label="FAQ" page="faq" onNavigate={onNavigate} />{' '}{tx('e le')}{' '}
        <InfoLink label={tx('Regole')} page="regole" onNavigate={onNavigate} />.
      </p>
    </div>
  )
}

// Contatti: manca il servizio che riceve i messaggi, quindi il modulo resta visibile ma non si può compilare né inviare.
export default function ContactsPage({ onNavigate }: { onNavigate: (page: Page) => void }) {
  const block = (e: FormEvent) => e.preventDefault()

  return (
    <InfoPage page="contatti" title={tx('CONTATTI')} subtitle={tx('ASSISTENZA')} sideTop={<WhereToLook onNavigate={onNavigate} />} onNavigate={onNavigate}>
      <form className="info-modulo" noValidate onSubmit={block} aria-describedby="contatti-stato">
        <p id="contatti-stato" className="info-avviso">
          <b>{tx('Il modulo non è attivo.')}</b>{' '}{tx('Il sito non può ricevere messaggi, quindi per ora non è possibile scriverci da qui.')}
        </p>

        <fieldset className="info-form" disabled>
          <fieldset className="info-campo">
            <legend className="info-etichetta">{tx('Argomento')}</legend>
            <div className="info-chips">
              {contactTabs.map((t) => (
                <button key={t} type="button" className="info-chip">{t}</button>
              ))}
            </div>
          </fieldset>

          <label className="info-campo">
            <span className="info-etichetta">Email</span>
            <input className="info-input" type="email" />
          </label>

          <label className="info-campo">
            <span className="info-etichetta">{tx('Oggetto')}{' '}<small>{tx('(facoltativo)')}</small></span>
            <input className="info-input" type="text" />
          </label>

          <label className="info-campo">
            <span className="info-etichetta">{tx('Messaggio')}</span>
            <textarea className="info-input" />
          </label>

          <div className="info-invia">
            <button type="submit" className="q-btn q-btn--acciaio">
              <span className="q-btn__in">{tx('Invio non attivo')}</span>
            </button>
          </div>
        </fieldset>
      </form>
    </InfoPage>
  )
}
