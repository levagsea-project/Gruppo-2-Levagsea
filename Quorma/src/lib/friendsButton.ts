import { useSyncExternalStore } from 'react'

// Il pulsante Amici sta nella barra in alto di ogni pagina (CurrencyBar), mentre il pannello vive in App.
// App scrive qui quante richieste aspettano e come si apre il pannello; il pulsante le legge.
type State = { requests: number; open: boolean; onOpen: () => void }

let state: State = { requests: 0, open: false, onOpen: () => {} }
const listeners = new Set<() => void>()

export function setFriendsButton(next: State) {
  if (next.requests === state.requests && next.open === state.open && next.onOpen === state.onOpen) return
  state = next
  listeners.forEach((l) => l())
}

export function useFriendsButton() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}
