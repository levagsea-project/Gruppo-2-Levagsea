import type { FactionId } from '../types/deck'
import { txAll } from '../lib/i18n'

// Tipi e costanti del profilo: partite giocate, statistiche e impostazioni.

/** L'esito di una partita o di una serie, visto dal giocatore. */
export type Result = 'vittoria' | 'sconfitta' | 'pareggio'
/** L'esito in parola, nella lingua del sito. */
export const resultLabel: Record<Result, string> = txAll({ vittoria: 'Vittoria', sconfitta: 'Sconfitta', pareggio: 'Pareggio' })

// Le mani di poker, dalla più debole alla più forte: stesso ordine del motore (HandType, letto al contrario).
// "Nessuna mano" = nessuna creatura in campo. I nomi sono quelli del vocabolario del motore (HandTypeCondition).
const HANDS: [engine: string, name: string][] = [
  ['NONE', 'Nessuna mano'],
  ['HIGH_CARD', 'Carta alta'],
  ['PAIR', 'Coppia'],
  ['TWO_PAIR', 'Doppia coppia'],
  ['FOUR_OF_A_SUIT', 'Quattro dello stesso seme'],
  ['THREE_OF_A_KIND', 'Tris'],
  ['STRAIGHT', 'Scala'],
  ['FLUSH', 'Colore'],
  ['FULL_HOUSE', 'Full'],
  ['FOUR_OF_A_KIND', 'Poker'],
  ['STRAIGHT_FLUSH', 'Scala colore'],
  ['ROYAL_FLUSH', 'Scala reale'],
  ['FIVE_OF_A_KIND', 'Pokerissimo'],
]
/** I nomi delle mani di poker, dalla più debole alla più forte. */
export const handOrder = HANDS.map(([, name]) => name)
const HAND_NAMES = new Map(HANDS)

/** Nome italiano di una mano del motore (es. TWO_PAIR → "Doppia coppia"): è anche quello salvato nel browser, a schermo passa da tx(). */
export const handName = (engine: string | undefined) => HAND_NAMES.get(engine ?? 'NONE') ?? engine ?? 'Nessuna mano'

// ---------- Storico (GET /matches, lib/matches.ts) ----------
// Si gioca a serie al meglio delle 3: lo storico è un elenco di serie, ognuna con le sue partite.
// Tutto è già visto da me: risultato, fazioni e avversario sono girati secondo il mio posto (mySeat).

/** Quello che si sa di una partita solo dal suo log: arriva con la serie appena giocata o dal replay. */
export type GameDetail = {
  turns: number
  /** vita finale (0 se è scesa sotto zero) */
  lifeMine: number
  lifeOpp: number
  /** la mia mano migliore della partita */
  best: string
  /** per ogni turno: [mia mano, mano avversaria] */
  turnHands: [string, string][]
}

/** Una partita della serie. */
export type Game = {
  /** 1, 2 o 3 */
  n: number
  matchId: string
  result: Result
  myFaction: FactionId
  oppFaction: FactionId
  /** millisecondi */
  playedAt: number
  /** nome del mio mazzo: il backend non lo dà, lo sappiamo solo per le serie avviate da questo browser */
  deck: string | null
  /** null = log non ancora letto (si chiede al replay) */
  detail: GameDetail | null
}

/** Una serie: chi, come, com'è finita. */
export type Series = {
  id: string
  /** il mio posto nella serie (A = l'ho avviata io): serve per leggere il log del replay */
  seat: 'A' | 'B'
  /** "Partita libera", "Classificata", "Sfida" o "Stanza" */
  mode: string
  /** solo nelle classificate: punti guadagnati o persi (chi difende ne vede la metà) */
  ratingChange: number | null
  /** ch-XXXX-XXXX (sfida) o rnd-XXXX-XXXX (stanza); assente nel matchmaking */
  code: string | null
  opponent: string
  result: Result
  /** partite vinte da me */
  won: number
  lost: number
  /** millisecondi */
  finishedAt: number
  /** risultato non ancora letto (sfide giocate mentre ero offline) */
  unread: boolean
  games: Game[]
}

/**
 * Statistiche del giocatore: da GET /me/stats, oppure calcolate dallo storico se il backend non risponde (lib/stats.ts).
 */
export type Overview = {
  /** serie giocate */
  total: number
  /** serie vinte */
  wins: number
  losses: number
  draws: number
  /**
   * calcolate dallo storico: partite di cui conosciamo il log (le mani contano solo quelle); null = dal backend, tutte
   */
  detailed: number | null
  /** turni su cui si contano le mani */
  turns: number
  /** le 5 mani più frequenti */
  hands: { name: string; percent: number }[]
  bestHand: { name: string; times: number } | null
  /** fazione con cui vinco di più (% partite vinte) */
  faction: { id: FactionId; percent: number; games: number } | null
  /**
   * Partite singole e combattimento: solo dal backend (lo storico del browser non ha i danni). null = dallo storico.
   */
  combat: { games: number; gamesWon: number; damage: number; spill: number; kills: number } | null
}

/** Impostazioni */
export type Settings = {
  music: number
  effects: number
  muteAll: boolean
  speed: 'Lenta' | 'Normale' | 'Veloce'
  /** ×1, ×2 o ×4 della battaglia (il backend accetta da 1 a 4) */
  battleSpeed: number
  showHands: boolean
  confirmPlay: boolean
  reduceMotion: boolean
  highContrast: boolean
}

/** Le impostazioni di base, per chi non le ha mai cambiate. */
export const defaultSettings: Settings = {
  music: 70, effects: 80, muteAll: false, speed: 'Normale', battleSpeed: 1,
  showHands: true, confirmPlay: false, reduceMotion: false, highContrast: false,
}
/** Le velocità del gioco proposte nelle Impostazioni. */
export const speeds: Settings['speed'][] = ['Lenta', 'Normale', 'Veloce']
