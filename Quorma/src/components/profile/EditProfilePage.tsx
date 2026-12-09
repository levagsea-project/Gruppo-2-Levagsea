import { useState } from 'react'
import { findAvatar } from '../../data/avatars'
import type { Page } from '../../data/navItems'
import { currentPlayer } from '../../data/player'
import { ApiError, translate } from '../../lib/api'
import { getSession, isDemoSession } from '../../lib/auth'
import { NAME_MAX, nameHint, updateProfile, validateName } from '../../lib/profile'
import CurrencyBar from '../layout/CurrencyBar'
import PageTitle from '../layout/PageTitle'
import AvatarPicker from './AvatarPicker'
import ProfileCard from './ProfileCard'
import '../../styles/landing/quorma-ds.css'
import '../../styles/profile.css'
import { tx } from '../../lib/i18n'

/**
 * Pagina "Modifica profilo": scegli nome e immagine, con l'anteprima a destra.
 * ANNULLA torna al profilo senza salvare, SALVA controlla il nome, lo manda al backend (PUT /me/profile) e torna al profilo.
 */
export default function EditProfilePage({ onNavigate }: { onNavigate: (page: Page) => void }) {
  const player = currentPlayer()
  const [name, setName] = useState(player.name)
  const login = isDemoSession() ? '' : (getSession()?.username ?? '')
  const [avatarId, setAvatarId] = useState(player.avatar.id)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async () => {
    const problem = validateName(name)
    if (problem) return setError(problem)
    setSaving(true)
    try {
      await updateProfile(name, avatarId)
      onNavigate('profilo')
    } catch (err) {
      const field = err instanceof ApiError ? err.fieldErrors.displayName : undefined // il nome rifiutato dal backend
      setError(field ? translate(field.code, field.params) : err instanceof Error && err.message ? err.message : tx('Non è stato possibile salvare.'))
      setSaving(false)
    }
  }

  return (
    <main className="page profile-page">
      <CurrencyBar />
      <PageTitle title={tx('MODIFICA PROFILO')} subtitle={tx('NOME E IMMAGINE')} />

      <div className="pf-body pe-body">
        <div className="pe-form">
          <label className="pf-label" htmlFor="pe-name">{tx('Nome del giocatore')}</label>
          <input
            id="pe-name"
            className="pe-input"
            value={name}
            required
            maxLength={NAME_MAX}
            aria-invalid={!!error}
            aria-describedby="pe-account pe-hint"
            onChange={(e) => {
              setName(e.target.value)
              setError('')
            }}
          />
          {/* il nome mostrato è diverso dal nome dell'account: cambiarlo non cambia come si accede */}
          {login && <p id="pe-account" className="pe-hint">{tx('È il nome che vedono gli altri giocatori. Per accedere usi sempre «{0}».', login)}</p>}
          <p id="pe-hint" className="pe-hint">{nameHint()}</p>
          <p role="alert" className="pe-error">{error}</p>

          <span className="pf-label">{tx('Immagine del profilo')}</span>
          <AvatarPicker value={avatarId} onChange={setAvatarId} />
          {isDemoSession() && <p className="pe-hint">{tx('Nome e immagine si vedono solo su questo browser.')}</p>}
        </div>

        <div className="pe-preview">
          <span className="pf-label">{tx('Anteprima')}</span>
          <ProfileCard name={name.trim().toUpperCase() || '—'} image={findAvatar(avatarId).image} />
        </div>
      </div>

      <div className="pe-actions">
        <button type="button" className="q-btn q-btn--acciaio" onClick={() => onNavigate('profilo')}>
          <span className="q-btn__in">{tx('Annulla')}</span>
        </button>
        <button type="button" className="q-btn q-btn--argento" onClick={() => void save()} disabled={saving} aria-busy={saving}>
          <span className="q-btn__in">{tx('Salva')}</span>
        </button>
      </div>
    </main>
  )
}
