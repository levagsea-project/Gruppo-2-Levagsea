import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import { findAvatar } from '../../data/avatars'
import { ApiError, GENERIC } from '../../lib/api'
import { tx } from '../../lib/i18n'
import { getPlayerProfile, overviewFromStats, type PlayerProfile } from '../../lib/stats'
import StatsPanel from '../profile/StatsPanel'
import '../../styles/profile.css'

/**
 * Il profilo di un altro giocatore (GET /users/{username}/profile): nome, immagine e statistiche, con lo stesso
 * pannello della propria panoramica. <dialog> sta sopra tutto, si chiude con Esc o toccando fuori.
 */
export default function PlayerProfileDialog({ username, onClose }: { username: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [profile, setProfile] = useState<PlayerProfile | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
    return () => opener?.focus?.()
  }, [])

  useEffect(() => {
    let current = true
    getPlayerProfile(username)
      .then((p) => current && setProfile(p))
      .catch((err: unknown) => current && setError(err instanceof ApiError ? err.message : GENERIC))
    return () => {
      current = false
    }
  }, [username])

  const onClick = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === ref.current) onClose()
  }
  const avatar = findAvatar(profile?.avatar)

  return createPortal(
    <dialog ref={ref} className="scambi-profilo" aria-labelledby="scambi-profilo-nome" onClick={onClick} onClose={onClose}>
      <div className="scambi-profilo__dentro">
        <header className="scambi-profilo__testa">
          <img src={avatar.thumb} alt="" width={64} height={64} />
          <div>
            <h2 id="scambi-profilo-nome">{profile?.displayName ?? username}</h2>
            <small>{username}</small>
          </div>
        </header>
        {error ? <p role="alert" className="scambi-vuoto">{error}</p> : <StatsPanel ready={!!profile} overview={overviewFromStats(profile?.stats ?? EMPTY)} emptyText={tx('Non ha ancora giocato una serie.')} />}
        <button type="button" className="q-btn q-btn--acciaio scambi-profilo__chiudi" onClick={onClose}>
          <span className="q-btn__in">{tx('Chiudi')}</span>
        </button>
      </div>
    </dialog>,
    document.body,
  )
}

const EMPTY = { series: 0, wins: 0, losses: 0, draws: 0, gamesPlayed: 0, gamesWon: 0, damageDealt: 0, spillDamage: 0, kills: 0, hands: [], factions: [] }
