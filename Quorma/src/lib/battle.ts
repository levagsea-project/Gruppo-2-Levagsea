// Dal log del motore alla battaglia da animare. Non calcola nessuna regola: legge gli eventi già accaduti e li racconta
// in "battute" (schieramento, mani, un colpo alla volta, effetti, rifornimento), ognuna con una frase e lo stato del campo.
// Alla fine di ogni turno il campo viene riallineato a quello scritto nel log, che è la fonte di verità.
import { handName, handOrder, type Result } from '../data/profile'
import type { FactionId, GameCard, SuitId } from '../types/deck'
import { NO_NAMES, type BattleNames } from './battleNames'
import { SUIT_NAMES, rankLabel, toFaction } from './cards'
import { otherSeat, resultFor, type MatchLog, type Seat } from './series'
import { tx, txAll, locale } from './i18n'

// ---------- Le parti del log che servono qui (schema match-log del motore) ----------
type CreatureRef = { side: Seat; lane: number; card_id: string }
type LaneState = { card_id: string; atk: number; def: number; destroyed: boolean }
type PlayerBoard = { life: number; deck_count: number; discard_count: number; lanes: (LaneState | null)[] }
/** Il campo di entrambi i giocatori in un momento della partita, come lo scrive il log del motore. */
export type Board = Record<Seat, PlayerBoard>
type StatChange = { stat: 'atk' | 'def' | 'life'; before: number; after: number }
type Modifier = { ability_id: string; kind: string; value: number }
type LogEvent = {
  type: string
  attacker?: CreatureRef
  target?: CreatureRef | { side: Seat; lane?: number }
  creature?: CreatureRef
  source?: CreatureRef
  from?: CreatureRef
  to?: CreatureRef
  side?: Seat
  lane?: number
  card_id?: string
  card_ids?: string[]
  ability_id?: string
  equipment_id?: string
  creature_id?: string
  reason?: string
  /** def_bonus_lost */
  cause?: 'expired' | 'confine'
  /** card_moved */
  position?: 'top' | 'bottom'
  /** deck_reshuffled */
  cards_returned?: number
  damage?: number
  def_after?: number
  killed?: boolean
  mutual_kill?: boolean
  spill?: number
  advantage_permille?: number
  spill_multiplier_permille?: number
  modifiers?: Modifier[]
  changes?: StatChange[]
}
type DeckCard = { id: string; kind: GameCard['kind']; rank?: number; suit?: SuitId; subfaction?: string; atk?: number; def?: number; name?: string; abilities?: GameCard['abilities'] }
type Totals = { damage_dealt: number; spill_damage: number; kills: number; creatures_lost: number }
type CardTotals = { side: Seat; card_id: string; damage_dealt: number; spill_damage: number; kills: number }
type Hand = { hand_type: string; attacker_lanes: number[]; multiplier_permille: number }
type Turn = {
  turn: number
  evaluation: Record<Seat, Hand>
  opening?: LogEvent[]
  cycle_1: LogEvent[]
  cycle_2: LogEvent[]
  refill: LogEvent[]
  end_of_turn?: LogEvent[]
  board: Board
}
type FullLog = {
  header: { starting_life: number; players: Record<Seat, { faction: string; deck: DeckCard[] }> }
  setup: { events?: LogEvent[]; board: Board }
  turns: Turn[]
  result: { outcome: 'A_WIN' | 'B_WIN' | 'DRAW'; reason: string; turns_played: number; life: Record<Seat, number> }
  totals: { players: Record<Seat, Totals>; cards: CardTotals[] }
}

// ---------- Battute ----------
/** lane da 1 a 5 */
export type LaneKey = { side: Seat; lane: number }
/** guarded: uno scudo o un'abilità ha tolto parte del danno */
export type Strike = { from: LaneKey; to: LaneKey; damage: number; spill: number; killed: boolean; guarded: boolean }
/** lane null = sulla vita */
export type Float = { side: Seat; lane: number | null; text: string; tone: 'danno' | 'cura' | 'forza' }
/** Una magia o un equipaggiamento in scena: pescato dal mazzo, tenuto in mano, poi bruciato (magia) o agganciato a una creatura (equipaggiamento).
 *  last: l'ultima battuta di quella carta; dopo, la magia brucia. */
export type CardPlay = { kind: 'magia' | 'equip'; side: Seat; id: string; act: 'pesca' | 'effetto' | 'equipaggia' | 'attesa' | 'perso'; to?: LaneKey; last?: boolean }
/** side = nome di una carta o di un giocatore, nel colore del suo lato */
export type StoryPart = { text: string; side?: Seat }
/**
 * Una battuta della battaglia: un passo da mostrare (schieramento, mani, colpi…), con il campo dopo il passo e quello che c'è da animare.
 */
export type Beat = {
  kind: 'schieramento' | 'mani' | 'colpi' | 'effetti' | 'rifornimento'
  turn: number
  label: string
  story: StoryPart[]
  /** abilità ed effetti particolari di questa battuta */
  tags: string[]
  /** durata a velocità ×1 */
  ms: number
  board: Board
  hands: Record<Seat, string> | null
  attackers: Record<Seat, number[]>
  strikes: Strike[]
  floats: Float[]
  /** le carte protagoniste: le altre si abbassano */
  focus: LaneKey[]
  /** carte protette in questa battuta (danno ridotto, attacco impedito): compare lo scudo */
  guards: LaneKey[]
  /** creature che cadono in questa battuta: lo scudo si spezza */
  fallen: LaneKey[]
  /** la magia o l'equipaggiamento di questa battuta */
  play: CardPlay | null
}

/** I totali di un lato in una partita: danni alle creature, danni alla vita, creature distrutte e perse. */
export type SideStats = { damage: number; spill: number; kills: number; lost: number }
/** Il riepilogo di una partita per il risultato: esito e motivo, turni, vita finale, mano migliore e carta migliore. */
export type GameStats = {
  n: number
  result: Result
  reason: string
  turns: number
  lifeMe: number
  lifeThem: number
  best: string
  me: SideStats
  them: SideStats
  mvp: { card: GameCard; damage: number; kills: number } | null
}
/** Una partita pronta da mettere in scena: le battute, le fazioni, i mazzi e il riepilogo. */
export type BattleGame = {
  n: number
  me: Seat
  beats: Beat[]
  startingLife: number
  factions: Record<Seat, FactionId>
  decks: Record<Seat, Map<string, DeckCard>>
  stats: GameStats
}

const BEAT_MS = { schieramento: 2200, mani: 2400, colpi: 2100, effetti: 1900, rifornimento: 1600 }
// i modificatori che tolgono danno al bersaglio: sulla carta colpita compare lo scudo
const GUARD = new Set(['damage_reduction_pct', 'damage_reduction_flat', 'damage_prevented'])
const KILL_MS = 400 // un colpo mortale resta a schermo un po' di più
const MAX_GAME_MS = 240_000 // a ×1 una partita non dura più di 4 minuti, anche se arriva a 50 turni

const REASONS: Record<string, string> = txAll({
  NO_CREATURES: 'Creature esaurite',
  LIFE_ZERO: 'Vita azzerata',
  BOTH_LOST: 'Sconfitti entrambi',
  TURN_50_LIFE: 'Turno 50, più vita',
  TURN_50_HAND: 'Turno 50, mano migliore',
  TURN_50_DRAW: 'Turno 50, parità',
})

/** Un numero con il separatore delle migliaia della lingua del sito. */
export const fmt = (n: number) => n.toLocaleString(locale())
const mult = (permille: number) => (permille / 1000).toLocaleString(locale(), { maximumFractionDigits: 2 })
const clone = (b: Board): Board => structuredClone(b)
const NO_ATTACKERS: Record<Seat, number[]> = { A: [], B: [] }

const fallbackName = (c: DeckCard) =>
  c.suit ? tx('{0} di {1}', rankLabel(c.rank ?? null), SUIT_NAMES[c.suit]) : c.kind === 'SPELL' ? tx('Magia') : tx('Equipaggiamento')

function toCard(c: DeckCard, faction: FactionId, atk = c.atk ?? null, def = c.def ?? null): GameCard {
  const suit = c.suit ?? null
  return {
    cardId: c.id,
    code: c.id,
    faction,
    kind: c.kind,
    name: c.name ?? fallbackName(c),
    subfaction: c.subfaction ?? null,
    suit,
    rank: c.rank ?? null,
    atk,
    def,
    slot: c.id,
    flavour: null,
    textLocale: 'it',
    sets: [],
    abilities: c.abilities,
  }
}

/** La carta in una corsia, con i valori attuali. */
export function cardOn(game: BattleGame, side: Seat, lane: LaneState): GameCard | null {
  const c = game.decks[side].get(lane.card_id)
  return c ? toCard(c, game.factions[side], lane.atk, lane.def) : null
}

/** DEF stampata sulla carta, per la barra della salute. */
export const baseDef = (game: BattleGame, side: Seat, cardId: string) => game.decks[side].get(cardId)?.def ?? 0

const isCreatureRef = (t: LogEvent['target']): t is CreatureRef => !!t && 'card_id' in t

const sameLane = (a: LaneKey, b: LaneKey) => a.side === b.side && a.lane === b.lane

function changeFloat(side: Seat, lane: number | null, c: StatChange): Float | null {
  const delta = c.after - c.before
  if (!delta) return null
  const sign = delta > 0 ? '+' : '−'
  const stat = c.stat === 'life' ? tx('Vita') : c.stat.toUpperCase()
  const tone = delta < 0 ? 'danno' : c.stat === 'atk' ? 'forza' : 'cura'
  return { side, lane, text: `${sign}${fmt(Math.abs(delta))} ${stat}`, tone }
}

/** Trasforma il log di una partita nelle battute da animare e nelle sue statistiche, viste da chi siede in `me`. */
export function buildBattle(raw: MatchLog, me: Seat, n: number, names: BattleNames = NO_NAMES): BattleGame {
  const log = raw as unknown as FullLog
  const them = otherSeat(me)
  const factions = { A: toFaction(log.header.players.A.faction), B: toFaction(log.header.players.B.faction) }
  const named = (c: DeckCard): [string, DeckCard] => [c.id, { ...c, name: names.cards.get(c.id), abilities: names.cardAbilities.get(c.id) }]
  const decks = { A: new Map(log.header.players.A.deck.map(named)), B: new Map(log.header.players.B.deck.map(named)) }

  const cardName = (side: Seat, id: string): StoryPart => {
    const c = decks[side].get(id)
    return { text: c ? (c.name ?? fallbackName(c)) : id, side }
  }
  const who = (side: Seat): StoryPart => ({ text: side === me ? tx('Tu') : tx('Avversario'), side })
  const abilityName = (id: string | undefined) => {
    if (!id) return tx('Abilità')
    const known = names.abilities.get(id)
    if (known) return known
    const synergy = /^(VINCOLO|FRATTURA|SPIRA|VESTIGIO)_(\d)$/.exec(id)
    if (synergy) return tx('Sinergia {0} {1}', SUIT_NAMES[synergy[1] as keyof typeof SUIT_NAMES], synergy[2])
    return tx('Abilità')
  }
  const modifierTag = (m: Modifier) => {
    const name = abilityName(m.ability_id)
    switch (m.kind) {
      case 'atk_bonus': return tx('{0} +{1} ATK', name, fmt(m.value))
      case 'atk_malus': return tx('{0} −{1} ATK', name, fmt(m.value))
      case 'atk_set': return tx('{0}: ATK {1}', name, fmt(m.value))
      case 'damage_reduction_pct': return tx('{0} −{1}% danni', name, m.value)
      case 'damage_reduction_flat': return tx('{0} −{1} danni', name, fmt(m.value))
      case 'damage_prevented': return tx('{0}: {1} danni evitati', name, fmt(m.value))
      case 'pierce_pct': return tx('{0}: ignora {1}% difese', name, m.value)
      case 'spill_multiplier': return tx('{0}: traboccamento ×{1}', name, mult(m.value))
      case 'spill_def_permille': return tx('{0}: traboccamento potenziato', name)
      case 'lethal': return tx('{0}: distrugge il bersaglio', name)
      default: return name
    }
  }

  let board = clone(log.setup.board)
  // Preparazione (regola 5.4): magie ed equipaggiamenti pescati riempiendo le corsie vengono messi da parte senza effetto
  // (card_set_aside, uno per carta), poi tornano nel mazzo, che si rimescola (deck_reshuffled). Una frase per lato:
  // «Tu metti da parte A e B: tornano nel mazzo, che si rimescola.»
  const setupEvents = log.setup.events ?? []
  const setupStory: StoryPart[] = (['A', 'B'] as Seat[]).flatMap((side) => {
    const aside = setupEvents.filter((e) => e.type === 'card_set_aside' && e.side === side && e.card_id)
    const back = setupEvents.find((e) => e.type === 'deck_reshuffled' && e.side === side)
    if (!aside.length && !back) return []
    if (!aside.length) {
      const n = back?.cards_returned ?? 0
      const text = n === 1 ? tx(': 1 magia o equipaggiamento torna nel mazzo, che si rimescola.') : tx(': {0} magie o equipaggiamenti tornano nel mazzo, che si rimescola.', n)
      return [{ text: ' ' }, who(side), { text }]
    }
    const names = aside.flatMap((e, i): StoryPart[] => [
      ...(i === 0 ? [] : [{ text: i === aside.length - 1 ? tx(' e ') : ', ' }]),
      cardName(side, e.card_id!),
    ])
    const verb = side === me ? tx(' metti da parte ') : tx(' mette da parte ')
    const end = back ? (aside.length === 1 ? tx(': torna nel mazzo, che si rimescola.') : tx(': tornano nel mazzo, che si rimescola.')) : '.'
    return [{ text: ' ' }, who(side), { text: verb }, ...names, { text: end }]
  })
  const beats: Beat[] = [
    {
      kind: 'schieramento', turn: 0, label: tx('Schieramento'), story: [{ text: tx('Le creature prendono posto nelle cinque corsie.') }, ...setupStory], tags: [],
      ms: BEAT_MS.schieramento, board: clone(board), hands: null, attackers: NO_ATTACKERS, strikes: [], floats: [], focus: [], guards: [], fallen: [], play: null,
    },
  ]

  for (const t of log.turns) {
    const hands = { A: handName(t.evaluation.A.hand_type), B: handName(t.evaluation.B.hand_type) }
    const attackers = { A: t.evaluation.A.attacker_lanes, B: t.evaluation.B.attacker_lanes }
    type Extra = Partial<Pick<Beat, 'strikes' | 'floats' | 'tags' | 'focus' | 'guards' | 'play'>>
    const push = (kind: Beat['kind'], label: string, story: StoryPart[], extra: Extra = {}) => {
      const strikes = extra.strikes ?? []
      const ms = BEAT_MS[kind] + (strikes.some((s) => s.killed) ? KILL_MS : 0)
      // chi cade ora: distrutta in questo campo e non in quello della battuta prima
      const before = beats[beats.length - 1]?.board
      const fallen: LaneKey[] = []
      for (const side of ['A', 'B'] as Seat[]) {
        board[side].lanes.forEach((l, i) => {
          if (l?.destroyed && !before?.[side].lanes[i]?.destroyed) fallen.push({ side, lane: i + 1 })
        })
      }
      const guards = [...(extra.guards ?? []), ...strikes.filter((x) => x.guarded).map((x) => x.to)]
      beats.push({ kind, turn: t.turn, label, story, tags: extra.tags ?? [], ms, board: clone(board), hands, attackers, strikes, floats: extra.floats ?? [], focus: extra.focus ?? [], guards, fallen, play: extra.play ?? null })
    }

    const handStory = (side: Seat): StoryPart[] => {
      const h = t.evaluation[side]
      const count = h.attacker_lanes.length
      return [who(side), { text: `: ${tx(handName(h.hand_type))} (×${mult(h.multiplier_permille)}), ${count === 1 ? tx('1 attaccante') : tx('{0} attaccanti', count)}` }]
    }
    push('mani', tx('Si valutano le mani'), [...handStory(me), { text: ' · ' }, ...handStory(them)], {
      focus: [...attackers.A.map((lane) => ({ side: 'A' as Seat, lane })), ...attackers.B.map((lane) => ({ side: 'B' as Seat, lane }))],
    })

    // Legge una fase. Il Ciclo 1 è simultaneo: si mostra un colpo alla volta per capirlo, ma le creature cadono tutte insieme alla fine.
    const readPhase = (events: LogEvent[], label: string, simultaneous: boolean) => {
      let kills: CreatureRef[] = []
      type EffectGroup = { key: string; head: StoryPart[]; tag: string; changes: StoryPart[][]; floats: Float[]; focus: LaneKey[]; play: CardPlay | null }
      let group = null as EffectGroup | null // effetti consecutivi della stessa abilità: una battuta sola

      const flushEffects = () => {
        if (group?.floats.length) {
          const shown = group.changes.slice(0, 3).flatMap((parts, i) => (i ? [{ text: ', ' }, ...parts] : parts))
          const more = group.changes.length > 3 ? [{ text: tx(' e altri {0}', group.changes.length - 3) }] : []
          push('effetti', tx('Effetto speciale'), [...group.head, { text: ': ' }, ...shown, ...more], { floats: group.floats, tags: [group.tag], focus: group.focus, play: group.play })
        }
        group = null
      }
      const flushKills = () => {
        if (!kills.length) return
        const fallen = kills
        kills = []
        for (const k of fallen) {
          const lane = board[k.side].lanes[k.lane - 1]
          if (lane) lane.destroyed = true
        }
        const list = fallen.flatMap((k, i) => (i ? [{ text: ', ' }, cardName(k.side, k.card_id)] : [cardName(k.side, k.card_id)]))
        push('effetti', tx('Fine del ciclo'), [...list, { text: fallen.length === 1 ? tx(' cade.') : tx(' cadono.') }], {
          floats: fallen.map((k) => ({ side: k.side, lane: k.lane, text: tx('Distrutta'), tone: 'danno' as const })),
          focus: fallen.map((k) => ({ side: k.side, lane: k.lane })),
        })
      }
      const settle = () => {
        flushEffects()
        flushKills()
      }

      for (const ev of events) {
        if (ev.type === 'attack_resolved' && ev.attacker && isCreatureRef(ev.target)) {
          flushEffects()
          const from = ev.attacker
          const to = ev.target
          const lane = board[to.side].lanes[to.lane - 1]
          if (lane) lane.def = ev.def_after ?? lane.def
          board[to.side].life -= ev.spill ?? 0
          if (ev.killed) {
            if (simultaneous) kills.push(to)
            else if (lane) lane.destroyed = true
          }
          const tags = (ev.modifiers ?? []).map(modifierTag)
          if (ev.advantage_permille && ev.advantage_permille > 1000) tags.push(tx('Vantaggio di sottofazione +{0}%', Math.round(ev.advantage_permille / 10 - 100)))
          if (ev.advantage_permille && ev.advantage_permille < 1000) tags.push(tx('Svantaggio di sottofazione −{0}%', Math.round(100 - ev.advantage_permille / 10)))
          const story: StoryPart[] = [cardName(from.side, from.card_id), { text: tx(' colpisce ') }, cardName(to.side, to.card_id), { text: tx(': {0} danni.', fmt(ev.damage ?? 0)) }]
          // nel Ciclo 1 i colpi si mostrano uno alla volta: "a vicenda" si può dire solo al secondo dei due
          if (ev.mutual_kill && kills.some((k) => sameLane(k, from))) story.push({ text: tx(' Si distruggono a vicenda.') })
          else if (ev.killed) story.push({ text: simultaneous ? tx(' Cadrà a fine ciclo.') : tx(' Distrutta.') })
          if (ev.spill) story.push({ text: tx(' {0} traboccano sulla vita (×{1}).', fmt(ev.spill), mult(ev.spill_multiplier_permille ?? 1000)) })
          push('colpi', label, story, {
            strikes: [{ from: { side: from.side, lane: from.lane }, to: { side: to.side, lane: to.lane }, damage: ev.damage ?? 0, spill: ev.spill ?? 0, killed: !!ev.killed, guarded: (ev.modifiers ?? []).some((m) => GUARD.has(m.kind)) }],
            tags: [...new Set(tags)],
            focus: [{ side: from.side, lane: from.lane }, { side: to.side, lane: to.lane }],
          })
        } else if (ev.type === 'attack_redirected' && ev.attacker && ev.to) {
          settle()
          push('effetti', tx('Effetto speciale'), [cardName(ev.attacker.side, ev.attacker.card_id), { text: tx(' viene deviata su ') }, cardName(ev.to.side, ev.to.card_id), { text: '.' }], {
            tags: [abilityName(ev.ability_id)],
            focus: [{ side: ev.attacker.side, lane: ev.attacker.lane }, { side: ev.to.side, lane: ev.to.lane }],
          })
        } else if (ev.type === 'attack_skipped' && ev.reason === 'PREVENTED' && ev.attacker) {
          settle()
          push('effetti', tx('Effetto speciale'), [cardName(ev.attacker.side, ev.attacker.card_id), { text: tx(': attacco impedito.') }], {
            tags: [tx('Attacco impedito')],
            focus: [{ side: ev.attacker.side, lane: ev.attacker.lane }],
            guards: [{ side: ev.attacker.side, lane: ev.attacker.lane }],
          })
        } else if (ev.type === 'creature_destroyed' && ev.creature) {
          const c = ev.creature
          if (kills.some((k) => sameLane(k, c))) continue
          const lane = board[c.side].lanes[c.lane - 1]
          if (lane && !lane.destroyed) {
            settle()
            lane.destroyed = true
            push('effetti', tx('Effetto speciale'), [cardName(c.side, c.card_id), { text: tx(' viene distrutta.') }], {
              floats: [{ side: c.side, lane: c.lane, text: tx('Distrutta'), tone: 'danno' }],
              focus: [{ side: c.side, lane: c.lane }],
            })
          }
        } else if (ev.type === 'creature_saved' && ev.creature) {
          const c = ev.creature
          kills = kills.filter((k) => !sameLane(k, c))
          settle()
          const lane = board[c.side].lanes[c.lane - 1]
          if (lane) lane.destroyed = false
          push('effetti', tx('Effetto speciale'), [cardName(c.side, c.card_id), { text: tx(' si salva dalla distruzione.') }], {
            floats: [{ side: c.side, lane: c.lane, text: tx('Salvata'), tone: 'cura' }],
            tags: [abilityName(ev.ability_id)],
            focus: [{ side: c.side, lane: c.lane }],
          })
        } else if ((ev.type === 'effect_resolved' || ev.type === 'card_effect_resolved') && ev.changes?.length && ev.target) {
          flushKills()
          const target = ev.target
          const creature = isCreatureRef(target) ? board[target.side].lanes[target.lane - 1] : null
          const sourceSide = ev.source?.side ?? ev.side ?? target.side
          const sourceId = ev.source?.card_id ?? ev.card_id ?? ''
          const key = `${sourceSide}:${sourceId}:${ev.ability_id}`
          if (group?.key !== key) {
            flushEffects()
            const isCard = ev.type === 'card_effect_resolved'
            const kind = decks[sourceSide].get(sourceId)?.kind
            const tag = isCard ? (kind === 'SPELL' ? tx('Magia') : kind === 'EQUIPMENT' ? tx('Equipaggiamento') : abilityName(ev.ability_id)) : abilityName(ev.ability_id)
            const head: StoryPart[] = [cardName(sourceSide, sourceId)]
            if (tag !== tx('Abilità') && !isCard) head.push({ text: tx(' attiva {0}', tag) })
            const play: CardPlay | null = isCard && (kind === 'SPELL' || kind === 'EQUIPMENT') ? { kind: kind === 'SPELL' ? 'magia' : 'equip', side: sourceSide, id: sourceId, act: 'effetto' } : null
            group = { key, head, tag, changes: [], floats: [], focus: ev.source ? [{ side: ev.source.side, lane: ev.source.lane }] : [], play }
          }
          const current = group!
          for (const c of ev.changes) {
            if (c.stat === 'life') board[target.side].life = c.after
            else if (creature) creature[c.stat] = c.after
            const onCreature = c.stat !== 'life' && isCreatureRef(target)
            const float = changeFloat(target.side, onCreature ? target.lane : null, c)
            if (!float) continue
            current.floats.push(float)
            const onItself = onCreature && target.side === sourceSide && target.card_id === sourceId // non ripete il nome della carta
            current.changes.push(onItself ? [{ text: float.text }] : onCreature ? [cardName(target.side, target.card_id), { text: ` ${float.text}` }] : [who(target.side), { text: ` ${float.text}` }])
            if (onCreature && !current.focus.some((k) => sameLane(k, target))) current.focus.push({ side: target.side, lane: target.lane })
          }
        } else if (ev.type === 'def_bonus_lost' && ev.creature && ev.changes?.length) {
          // Un bonus di DEF finito (expired) o tolto da Confine: la DEF scende senza che si risolva un effetto.
          // Con DEF a 0 o meno segue creature_destroyed (o creature_saved), che mostra la caduta.
          settle()
          const c = ev.creature
          const lane = board[c.side].lanes[c.lane - 1]
          const change = ev.changes[0]
          if (lane) lane.def = change.after
          const float = changeFloat(c.side, c.lane, change)
          const confine = ev.cause === 'confine'
          push('effetti', tx('Effetto speciale'), [cardName(c.side, c.card_id), { text: confine ? tx(' perde i bonus di DEF per Confine.') : tx(' perde il bonus di DEF: è finito.') }], {
            floats: float ? [float] : [],
            tags: [confine ? abilityName(ev.ability_id) : tx('Bonus scaduto')],
            focus: [{ side: c.side, lane: c.lane }],
          })
        } else if (ev.type === 'creature_discarded' && ev.creature) {
          settle()
          board[ev.creature.side].lanes[ev.creature.lane - 1] = null
        } else if ((ev.type === 'card_drawn' || ev.type === 'creature_returned') && ev.side && ev.lane && ev.card_id) {
          flushEffects()
          const c = decks[ev.side].get(ev.card_id)
          board[ev.side].lanes[ev.lane - 1] = { card_id: ev.card_id, atk: c?.atk ?? 0, def: c?.def ?? 0, destroyed: false }
          if (ev.type === 'creature_returned') {
            push('effetti', tx('Effetto speciale'), [cardName(ev.side, ev.card_id), { text: tx(' torna in campo dagli scarti.') }], {
              tags: [tx('Ritorno')],
              focus: [{ side: ev.side, lane: ev.lane }],
            })
          }
        } else if (ev.type === 'spell_resolved' && ev.side && ev.card_id) {
          settle()
          push('effetti', tx('Magia pescata'), [{ text: ev.side === me ? tx('Lanci ') : tx('L’avversario lancia ') }, cardName(ev.side, ev.card_id), { text: '.' }], { tags: [tx('Magia')], play: { kind: 'magia', side: ev.side, id: ev.card_id, act: 'pesca' } })
        } else if (ev.type === 'equipment_applied' && ev.side && ev.lane && ev.equipment_id && ev.creature_id) {
          settle()
          push('effetti', tx('Equipaggiamento'), [cardName(ev.side, ev.equipment_id), { text: tx(' va a ') }, cardName(ev.side, ev.creature_id), { text: '.' }], {
            tags: [tx('Equipaggiamento')],
            focus: [{ side: ev.side, lane: ev.lane }],
            play: { kind: 'equip', side: ev.side, id: ev.equipment_id, act: 'equipaggia', to: { side: ev.side, lane: ev.lane } },
          })
        // effect_triggered (un'abilità entra in pila) non ha una battuta: quello che fa si vede con effect_resolved.
        } else if (ev.type === 'effect_fizzled' && ev.source) {
          // Un effetto in pila che non fa niente: il bersaglio è caduto o non ce n'è più uno valido (regola 12.4).
          settle()
          const s = ev.source
          const why = ev.reason === 'TARGET_DESTROYED' ? tx(' non ha effetto: il bersaglio è già caduto.') : tx(' non ha effetto: nessun bersaglio valido.')
          push('effetti', tx('Effetto speciale'), [cardName(s.side, s.card_id), { text: why }], { tags: [abilityName(ev.ability_id)], focus: [{ side: s.side, lane: s.lane }] })
        } else if (ev.type === 'card_moved' && ev.side && ev.card_id) {
          settle()
          push('effetti', tx('Effetto speciale'), [cardName(ev.side, ev.card_id), { text: ev.position === 'top' ? tx(' va in cima al mazzo.') : tx(' va in fondo al mazzo.') }], { tags: [tx('Mazzo')] })
        } else if (ev.type === 'equipment_pending' && ev.side && ev.card_id) {
          settle()
          push('effetti', tx('Equipaggiamento'), [cardName(ev.side, ev.card_id), { text: tx(' aspetta la prossima creatura pescata.') }], { tags: [tx('Equipaggiamento')], play: { kind: 'equip', side: ev.side, id: ev.card_id, act: 'attesa' } })
        } else if (ev.type === 'equipment_lost' && ev.side && ev.card_id) {
          settle()
          push('effetti', tx('Equipaggiamento'), [cardName(ev.side, ev.card_id), { text: tx(' va perso: nessuna creatura lo riceve.') }], { tags: [tx('Equipaggiamento')], play: { kind: 'equip', side: ev.side, id: ev.card_id, act: 'perso' } })
        } else if (ev.type === 'lane_left_empty' && ev.side && ev.lane) {
          settle()
          push('effetti', tx('Mazzo finito'), [who(ev.side), { text: tx(': nessuna carta da pescare, la corsia {0} resta vuota.', ev.lane) }], { focus: [{ side: ev.side, lane: ev.lane }] })
        } else if (ev.type === 'refill_prevented' && ev.side && ev.lane && ev.card_id) {
          settle()
          push('effetti', tx('Effetto speciale'), [cardName(ev.side, ev.card_id), { text: tx(' tiene vuota la corsia {0}.', ev.lane) }], { focus: [{ side: ev.side, lane: ev.lane }] })
        } else if (ev.type === 'cards_milled' && ev.side && ev.card_ids?.length) {
          settle()
          push('effetti', tx('Effetto speciale'), [who(ev.side), { text: tx(': {0} {1} dal mazzo.', ev.card_ids.length, ev.card_ids.length === 1 ? tx('carta scartata') : tx('carte scartate')) }], { tags: [abilityName(ev.ability_id)] })
        }
      }
      settle()
    }

    readPhase(t.opening ?? [], tx('Inizio del turno'), false)
    readPhase(t.cycle_1, tx('Ciclo 1 · colpi tutti insieme'), true)
    readPhase(t.cycle_2, tx('Ciclo 2 · un colpo alla volta'), false)
    readPhase(t.refill, tx('Rifornimento'), false)
    readPhase(t.end_of_turn ?? [], tx('Fine del turno'), false)

    // Rifornimento: il campo diventa quello scritto nel log.
    const drawn = (side: Seat) => t.refill.filter((e) => e.type === 'card_drawn' && e.side === side).length
    board = clone(t.board)
    if (drawn(me) + drawn(them) > 0) {
      const part = (side: Seat): StoryPart[] => [who(side), { text: ` ${drawn(side)} ${drawn(side) === 1 ? tx('nuova creatura') : tx('nuove creature')}` }]
      const parts = [me, them].filter((s) => drawn(s) > 0).flatMap((s, i) => (i ? [{ text: ', ' }, ...part(s)] : part(s)))
      push('rifornimento', tx('Rifornimento'), [{ text: tx('Le corsie si riempiono. ') }, ...parts, { text: '.' }])
    } else {
      beats[beats.length - 1].board = clone(board)
    }
  }

  // Partite molto lunghe: il ritmo si accorcia in proporzione, così ×1 resta guardabile.
  const total = beats.reduce((sum, b) => sum + b.ms, 0)
  // l'ultima battuta di ogni lancio di magia: finito l'effetto, la carta brucia (la stessa magia può tornare più volte)
  const open = new Map<string, Beat>()
  const close = (x: Beat | undefined) => {
    if (x?.play) x.play = { ...x.play, last: true }
  }
  for (const b of beats) {
    if (b.play?.kind !== 'magia') continue
    const key = `${b.play.side}:${b.play.id}`
    if (b.play.act === 'pesca') close(open.get(key))
    open.set(key, b)
  }
  for (const x of open.values()) close(x)
  if (total > MAX_GAME_MS) for (const b of beats) b.ms = Math.round((b.ms * MAX_GAME_MS) / total)

  const side = (s: Seat): SideStats => {
    const p = log.totals.players[s]
    return { damage: p.damage_dealt, spill: p.spill_damage, kills: p.kills, lost: p.creatures_lost }
  }
  const myCards = log.totals.cards.filter((c) => c.side === me && c.damage_dealt + c.spill_damage > 0)
  const top = myCards.reduce<CardTotals | null>((best, c) => (!best || c.damage_dealt + c.spill_damage > best.damage_dealt + best.spill_damage ? c : best), null)
  const topCard = top ? decks[me].get(top.card_id) : undefined
  const best = log.turns.map((t) => handName(t.evaluation[me].hand_type)).sort((a, b) => handOrder.indexOf(b) - handOrder.indexOf(a))[0] ?? handName('NONE')

  return {
    n,
    me,
    beats,
    startingLife: log.header.starting_life,
    factions,
    decks,
    stats: {
      n,
      result: resultFor(log.result.outcome, me),
      reason: REASONS[log.result.reason] ?? '',
      turns: log.result.turns_played,
      lifeMe: Math.max(0, log.result.life[me]),
      lifeThem: Math.max(0, log.result.life[them]),
      best,
      me: side(me),
      them: side(them),
      mvp: top && topCard ? { card: toCard(topCard, factions[me]), damage: top.damage_dealt + top.spill_damage, kills: top.kills } : null,
    },
  }
}
