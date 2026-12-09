// I "tipi" descrivono la forma dei dati: così TypeScript ci avvisa se sbagliamo.
import type { AbilityText } from '../lib/cardAbilities'

/** Le due fazioni del frontend: umani (Resistenza Umana) e artificiali (Potenze Artificiali). */
export type FactionId = 'umani' | 'artificiali'

/** un seme e quante creature ha */
export type Suit = { name: string; value: number }

/**
 * Un mazzo nella lista (GET /decks). Il backend accetta solo mazzi di 32 carte che rispettano le regole,
 * quindi un mazzo salvato è sempre completo: può però diventare "obsoleto" quando cambia il pool di carte.
 */
export type Deck = {
  id: string
  /** es. "Mazzo 01" */
  name: string
  faction: FactionId
  /** carte inserite */
  cards: number
  /** carte necessarie (32) */
  maxCards: number
  /** è il mazzo di difesa della sua fazione */
  defense: boolean
  /** non più valido per il pool di carte attuale: non si può usare finché non lo modifichi */
  outdated: boolean
}

// ---------- Carte ----------
/** Il tipo di una carta: creatura, magia o equipaggiamento. */
export type CardKind = 'CREATURE' | 'SPELL' | 'EQUIPMENT'
/** Il seme di una creatura. */
export type SuitId = 'VINCOLO' | 'FRATTURA' | 'SPIRA' | 'VESTIGIO'

/** Una carta del gioco (dati della carta, non della singola copia posseduta). */
export type GameCard = {
  cardId: string
  code: string
  faction: FactionId
  kind: CardKind
  name: string
  /** es. SEKTAC (solo creature) */
  subfaction: string | null
  /** solo creature */
  suit: SuitId | null
  /** 1 = Asso … 11 Jack, 12 Queen, 13 King (solo creature) */
  rank: number | null
  atk: number | null
  def: number | null
  /** posto nel mazzo: una creatura per seme e rango, una copia per magia o equipaggiamento */
  slot: string
  /** testo di colore, nella lingua textLocale */
  flavour: string | null
  /** lingua di name e flavour (es. "it"): quella chiesta se la carta ce l'ha, altrimenti l'italiano */
  textLocale: string
  /** set della carta (es. BASE, "Set base") */
  sets: { code: string; name: string }[]
  /** abilità con il loro testo (lib/cardAbilities.ts) */
  abilities?: AbilityText[]
  /** copia di un mazzo iniziale (originType STARTER in GET /collection): non si scambia mai */
  starter?: boolean
  /** effetti della carta che non si sanno descrivere */
  untextedAbilities?: number
}

/** Una copia posseduta di una carta (GET /collection): nel mazzo si mette la copia, non la carta. */
export type OwnedCard = GameCard & { instanceId: string }

/** Un mazzo con le sue carte (GET /decks/{id}). */
export type DeckDetail = Deck & { snapshotId: string; cardList: OwnedCard[] }

/** Conteggi del mazzo scelto, calcolati dalle sue carte (GET /decks/{id}). */
export type DeckStats = {
  creatures: number
  /** magie / equipaggiamenti */
  spells: number
  /** solo magie */
  magic: number
  /** solo equipaggiamenti */
  equipment: number
  suits: Suit[]
}

/** "Posso giocare?" (GET /decks/play-status): serve un mazzo di difesa valido per entrambe le fazioni. */
export type PlayStatus = {
  canPlay: boolean
  /** fazioni senza mazzo di difesa */
  missingDefense: FactionId[]
  /** fazioni con il mazzo di difesa obsoleto */
  outdatedDefense: FactionId[]
  outdatedDecks: { id: string; name: string; faction: FactionId; defense: boolean }[]
  /** fazioni con il mazzo di difesa a cui mancano carte (cedute in uno scambio) */
  incompleteDefense: FactionId[]
  incompleteDecks: { id: string; name: string; faction: FactionId; defense: boolean; cardCount: number }[]
}
