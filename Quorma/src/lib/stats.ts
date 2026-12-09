import type { Overview, Series } from '../data/profile'
import { handName, handOrder } from '../data/profile'
import type { FactionId } from '../types/deck'
import { authedRequest } from './auth'
import { toFaction } from './cards'

// Statistiche del giocatore. Le dà il backend (GET /me/stats, GET /users/{username}/profile) su tutte le serie
// giocate: una serie compare qualche secondo dopo la fine. Se il backend non risponde (o in modalità demo) si
// calcolano dallo storico che il browser ha (computeOverview), con le mani solo delle partite di cui conosce il log.

/** Le statistiche del giocatore come le dà il backend (GET /me/stats). */
export type StatsResponse = {
  series: number
  wins: number
  losses: number
  draws: number
  gamesPlayed: number
  gamesWon: number
  damageDealt: number
  spillDamage: number
  kills: number
  /** dalla più frequente; solo le mani avute */
  hands: { hand: string; turns: number }[]
  factions: { faction: string; gamesPlayed: number; gamesWon: number }[]
}

/** Un altro giocatore: nome, immagine e statistiche (GET /users/{username}/profile). */
export type PlayerProfile = { username: string; displayName: string; avatar: string; stats: StatsResponse }

/** Le statistiche del giocatore (GET /me/stats). */
export const getMyStats = () => authedRequest<StatsResponse>('GET', '/me/stats')

/** Le cifre di una carta giocata (GET /me/stats/cards): dalla più giocata; le carte mai giocate non ci sono. */
export type CardStats = {
  cardId: string
  cardCode: string
  /** nella lingua chiesta, se la carta ce l'ha (altrimenti in italiano) */
  name: string
  /** partite in cui era nel mazzo */
  matchesPlayed: number
  matchesWon: number
  timesDrawn: number
  damageDealt: number
  spillDamage: number
  kills: number
}
/** Le cifre delle carte giocate (GET /me/stats/cards). */
export const getMyCardStats = () => authedRequest<CardStats[]>('GET', '/me/stats/cards')
/** Il profilo pubblico di un altro giocatore, con le sue statistiche. */
export const getPlayerProfile = (username: string) => authedRequest<PlayerProfile>('GET', `/users/${encodeURIComponent(username)}/profile`)

/** Le statistiche del backend nella forma che mostra il profilo. */
export function overviewFromStats(s: StatsResponse): Overview {
  const turns = s.hands.reduce((sum, h) => sum + h.turns, 0)
  const named = s.hands.map((h) => ({ name: handName(h.hand), turns: h.turns }))
  const hands = named.slice(0, 5).map((h) => ({ name: h.name, percent: turns ? Math.round((h.turns / turns) * 100) : 0 }))
  const strongest = [...named].filter((h) => h.name !== handName('NONE')).sort((a, b) => handOrder.indexOf(b.name) - handOrder.indexOf(a.name))[0]
  const ranked = s.factions
    .filter((f) => f.gamesPlayed > 0)
    .sort((a, b) => b.gamesWon / b.gamesPlayed - a.gamesWon / a.gamesPlayed || b.gamesPlayed - a.gamesPlayed)
  const best = ranked[0]
  return {
    total: s.series,
    wins: s.wins,
    losses: s.losses,
    draws: s.draws,
    detailed: null,
    turns,
    hands,
    bestHand: strongest ? { name: strongest.name, times: strongest.turns } : null,
    faction: best ? { id: toFaction(best.faction), percent: Math.round((best.gamesWon / best.gamesPlayed) * 100), games: best.gamesPlayed } : null,
    combat: { games: s.gamesPlayed, gamesWon: s.gamesWon, damage: s.damageDealt, spill: s.spillDamage, kills: s.kills },
  }
}

/** Dallo storico alle statistiche del profilo: la riserva quando il backend non le dà. */
export function computeOverview(series: Series[]): Overview {
  const count = (r: Series['result']) => series.filter((s) => s.result === r).length
  const games = series.flatMap((s) => s.games)

  // Mani: solo dalle partite di cui conosciamo il log (giocate da qui o già aperte nel dettaglio).
  const detailed = games.filter((g) => g.detail)
  const handCounts = new Map<string, number>()
  let turns = 0
  for (const g of detailed) {
    for (const [mine] of g.detail!.turnHands) {
      handCounts.set(mine, (handCounts.get(mine) ?? 0) + 1)
      turns++
    }
  }
  const hands = [...handCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, n]) => ({ name, percent: Math.round((n / turns) * 100) }))

  // Mano migliore: la più forte tra tutte quelle fatte.
  const strongest = [...handCounts.keys()].sort((a, b) => handOrder.indexOf(b) - handOrder.indexOf(a))[0]
  const bestHand = strongest ? { name: strongest, times: handCounts.get(strongest) ?? 0 } : null

  // Fazione con cui vinco di più. In una serie le fazioni si scambiano, quindi "la più giocata" sarebbe sempre
  // circa metà e metà: conta la percentuale di partite vinte con ciascuna (a parità, quella con più partite).
  const byFaction = new Map<FactionId, { played: number; won: number }>()
  for (const g of games) {
    const f = byFaction.get(g.myFaction) ?? { played: 0, won: 0 }
    f.played++
    if (g.result === 'vittoria') f.won++
    byFaction.set(g.myFaction, f)
  }
  const ranked = [...byFaction.entries()].sort(([, a], [, b]) => b.won / b.played - a.won / a.played || b.played - a.played)
  const faction = ranked.length
    ? { id: ranked[0][0], percent: Math.round((ranked[0][1].won / ranked[0][1].played) * 100), games: ranked[0][1].played }
    : null

  return {
    total: series.length,
    wins: count('vittoria'),
    losses: count('sconfitta'),
    draws: count('pareggio'),
    detailed: detailed.length,
    turns,
    hands,
    bestHand,
    faction,
    combat: null,
  }
}
