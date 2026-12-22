/**
 * Schnauz Go: the rules of the game as pure functions (no React, no database, no clock).
 *
 * Terms: a "hand" (Blatt) is dealt and played out once, a "round" (Runde) is many
 * hands until one player is left. The same module runs in the browser (test mode
 * against bots), on the server and in the tests. Time and randomness come in via `Ctx`.
 *
 * The full state contains every hidden card. Never send it to a client: use viewFor().
 */
import { DECK, scoreHand, type Card, type Score } from './cards.ts'
import { shuffle, type RandomInt } from './random.ts'
import {
  AWAY_AFTER, AWAY_TURN_MS, HANDOVER_MS, MAX_PLAYERS, MIN_PLAYERS, SHOVES_PER_HAND, START_LIVES,
  TURN_MS, TURNS_BEFORE_KNOCK, pickFirstOut,
} from './rules.ts'

export type Ctx = { now: number; random: RandomInt }

export type Phase =
  | 'dealer' // dealer picks one of two packets
  | 'turn' // somebody is to move
  | 'handover' // hand over, cards face up
  | 'finished' // round over, cards of the last hand face up

export type GoPlayer = {
  id: string
  lives: number
  out: boolean
  hand: Card[]
  /** Own turns in this hand. */
  turns: number
  shoves: number
  /** Timeouts in a row. */
  missed: number
  away: boolean
}

export type HandResult = {
  reason: 'knock' | 'schnauz' | 'feuer'
  /** Who knocked / who had Schnauz or Feuer. */
  by: string[]
  hands: Record<string, Card[]>
  scores: Record<string, Score>
  losers: string[]
  out: string[]
  /** Everybody left would have gone out: nobody loses a life, same dealer deals again. */
  replay: boolean
}

/** What happened, in order, for animations. Contains only what everybody at the table sees. */
export type GoEvent = { seq: number } & (
  | { type: 'deal'; handNo: number; dealer: string }
  | { type: 'look'; player: string; packet: 0 | 1 }
  | { type: 'decide'; player: string; kept: boolean; middle: Card[] }
  | { type: 'swapOne'; player: string; gave: Card; took: Card; middleIndex: number }
  | { type: 'swapAll'; player: string; gave: Card[]; took: Card[] }
  | { type: 'shove'; player: string }
  | { type: 'newMiddle'; middle: Card[] }
  | { type: 'knock'; player: string }
  | { type: 'stay'; player: string }
  | { type: 'handEnd'; result: HandResult }
  | { type: 'roundEnd'; winner: string }
)
type NewEvent = GoEvent extends infer E ? (E extends GoEvent ? Omit<E, 'seq'> : never) : never

export type RoundState = {
  id: string
  stake: number
  /** Clockwise seat order. */
  players: GoPlayer[]
  dealer: string
  phase: Phase
  turn: string | null
  handNo: number
  deck: Card[]
  middle: Card[]
  discard: Card[]
  /** The dealer's two face-down packets while choosing. */
  packets: { cards: [Card[], Card[]]; viewed: 0 | 1 | null } | null
  knockedBy: string | null
  /** Shoves directly after each other. */
  shoveRun: number
  deadline: number | null
  result: HandResult | null
  firstOut: string | null
  reachedFinal: string[]
  fires: { playerId: string; at: number }[]
  winner: string | null
  startedAt: number
  endedAt: number | null
  seq: number
  /** Events of the current hand. */
  log: GoEvent[]
}

export type GoAction =
  | { type: 'look'; packet: 0 | 1 }
  | { type: 'keep' }
  | { type: 'lay' }
  | { type: 'swapOne'; handIndex: number; middleIndex: number }
  | { type: 'swapAll' }
  | { type: 'shove' }
  | { type: 'knock' }
  | { type: 'stay' }
export type ActionType = GoAction['type']

export type GoError =
  | 'unknownPlayer' | 'notYourTurn' | 'wrongPhase' | 'alreadyLooked' | 'lookFirst' | 'badCard'
  | 'shoveUsed' | 'shoveAfterKnock' | 'knockTooEarly' | 'alreadyKnocked' | 'stayOnlyAfterKnock' | 'tooEarly'

export type StepResult = { ok: true; state: RoundState } | { ok: false; error: GoError }

// ---------- Helpers ----------

const fail = (error: GoError): StepResult => ({ ok: false, error })
/** Private copy to modify. Events and hand results are never changed once written, so they are shared. */
const clone = (s: RoundState): RoundState => ({
  ...s,
  players: s.players.map(p => ({ ...p, hand: [...p.hand] })),
  deck: [...s.deck],
  middle: [...s.middle],
  discard: [...s.discard],
  packets: s.packets && { ...s.packets },
  reachedFinal: [...s.reachedFinal],
  fires: [...s.fires],
  log: [...s.log],
})
const get = (s: RoundState, id: string) => s.players.find(p => p.id === id)!

export const activePlayers = (s: Pick<RoundState, 'players'>) => s.players.filter(p => !p.out)

function emit(s: RoundState, e: NewEvent) {
  s.log.push({ ...e, seq: ++s.seq } as GoEvent)
}

/** Seat order starting right after `id` (that player comes last). */
function clockwiseAfter(s: RoundState, id: string): GoPlayer[] {
  const i = s.players.findIndex(p => p.id === id)
  return [...s.players.slice(i + 1), ...s.players.slice(0, i + 1)]
}

function nextActive(s: RoundState, id: string): GoPlayer {
  return clockwiseAfter(s, id).find(p => !p.out)!
}

function turnMs(p: GoPlayer) {
  return p.away ? AWAY_TURN_MS : TURN_MS
}

// ---------- Dealing ----------

export type RoundConfig = { id: string; playerIds: string[]; dealerId: string; stake: number }

/** Starts a round and deals its first hand. `playerIds` in clockwise seat order. */
export function createRound(cfg: RoundConfig, ctx: Ctx): RoundState {
  const n = cfg.playerIds.length
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) throw new Error(`Schnauz Go geht mit ${MIN_PLAYERS} bis ${MAX_PLAYERS} Spielern`)
  if (new Set(cfg.playerIds).size !== n) throw new Error('Ein Spieler sitzt doppelt am Tisch')
  if (!cfg.playerIds.includes(cfg.dealerId)) throw new Error('Der Geber sitzt nicht am Tisch')
  const s: RoundState = {
    id: cfg.id,
    stake: cfg.stake,
    players: cfg.playerIds.map(id => ({
      id, lives: START_LIVES, out: false, hand: [], turns: 0, shoves: 0, missed: 0, away: false,
    })),
    dealer: cfg.dealerId,
    phase: 'dealer',
    turn: null,
    handNo: 0,
    deck: [],
    middle: [],
    discard: [],
    packets: null,
    knockedBy: null,
    shoveRun: 0,
    deadline: null,
    result: null,
    firstOut: null,
    reachedFinal: [],
    fires: [],
    winner: null,
    startedAt: ctx.now,
    endedAt: null,
    seq: 0,
    log: [],
  }
  deal(s, ctx)
  return s
}

function deal(s: RoundState, ctx: Ctx) {
  const deck = shuffle(DECK, ctx.random)
  s.handNo++
  s.phase = 'dealer'
  s.turn = null
  s.middle = []
  s.discard = []
  s.knockedBy = null
  s.shoveRun = 0
  s.result = null
  s.log = []
  for (const p of s.players) {
    p.turns = 0
    p.shoves = 0
    p.hand = p.out || p.id === s.dealer ? [] : deck.splice(0, 3)
  }
  s.packets = { cards: [deck.splice(0, 3), deck.splice(0, 3)], viewed: null }
  s.deck = deck
  s.deadline = ctx.now + turnMs(get(s, s.dealer))
  emit(s, { type: 'deal', handNo: s.handNo, dealer: s.dealer })
}

/** Deals the next hand after the pause. */
export function startNextHand(state: RoundState, ctx: Ctx): StepResult {
  if (state.phase !== 'handover') return fail('wrongPhase')
  const s = clone(state)
  if (!s.result!.replay) s.dealer = nextActive(s, s.dealer).id
  deal(s, ctx)
  return { ok: true, state: s }
}

// ---------- What is allowed ----------

/** Whose decision the game is waiting for (null between hands). */
export function toMove(s: Pick<RoundState, 'phase' | 'dealer' | 'turn'>): string | null {
  return s.phase === 'dealer' ? s.dealer : s.phase === 'turn' ? s.turn : null
}

/** Everything the move rules need; both the full state and a player's view provide it. */
type MoveInfo = {
  phase: Phase
  dealer: string
  turn: string | null
  knockedBy: string | null
  packets: { viewed: 0 | 1 | null } | null
}

/** Why this player may not do that now, or null if they may. */
export function whyNot(
  s: MoveInfo,
  p: { id: string; turns: number; shoves: number },
  type: ActionType
): GoError | null {
  const dealerMove = type === 'look' || type === 'keep' || type === 'lay'
  if (s.phase !== (dealerMove ? 'dealer' : 'turn')) return 'wrongPhase'
  if (toMove(s) !== p.id) return 'notYourTurn'
  switch (type) {
    case 'look':
      return s.packets!.viewed === null ? null : 'alreadyLooked'
    case 'keep':
    case 'lay':
      return s.packets!.viewed === null ? 'lookFirst' : null
    case 'shove':
      return s.knockedBy ? 'shoveAfterKnock' : p.shoves >= SHOVES_PER_HAND ? 'shoveUsed' : null
    case 'knock':
      return s.knockedBy ? 'alreadyKnocked' : p.turns < TURNS_BEFORE_KNOCK ? 'knockTooEarly' : null
    case 'stay':
      return s.knockedBy ? null : 'stayOnlyAfterKnock'
    default:
      return null
  }
}

const ALL_TYPES: ActionType[] = ['look', 'keep', 'lay', 'swapOne', 'swapAll', 'shove', 'knock', 'stay']

export function legalActions(s: RoundState, playerId: string): ActionType[] {
  const p = s.players.find(x => x.id === playerId)
  if (!p || p.out) return []
  return ALL_TYPES.filter(t => whyNot(s, p, t) === null)
}

// ---------- Moves ----------

export function applyAction(state: RoundState, playerId: string, action: GoAction, ctx: Ctx): StepResult {
  const player = state.players.find(p => p.id === playerId)
  if (!player || player.out) return fail('unknownPlayer')
  const error = whyNot(state, player, action.type)
  if (error) return fail(error)
  if (action.type === 'swapOne' && !([action.handIndex, action.middleIndex] as unknown[]).every(i => i === 0 || i === 1 || i === 2)) {
    return fail('badCard')
  }
  if (action.type === 'look' && action.packet !== 0 && action.packet !== 1) return fail('badCard')

  const s = clone(state)
  const p = get(s, playerId)
  p.missed = 0
  p.away = false
  perform(s, p, action, ctx)
  return { ok: true, state: s }
}

/** Runs an already validated move on a private copy of the state. */
function perform(s: RoundState, p: GoPlayer, action: GoAction, ctx: Ctx) {
  switch (action.type) {
    case 'look':
      s.packets!.viewed = action.packet
      s.deadline = ctx.now + turnMs(p)
      emit(s, { type: 'look', player: p.id, packet: action.packet })
      return
    case 'keep':
    case 'lay': {
      const { cards, viewed } = s.packets!
      const kept = action.type === 'keep'
      const seen = cards[viewed!]
      const other = cards[viewed === 0 ? 1 : 0]
      p.hand = [...(kept ? seen : other)]
      s.middle = [...(kept ? other : seen)]
      s.packets = null
      emit(s, { type: 'decide', player: p.id, kept, middle: [...s.middle] })
      // Dealt Feuer or Schnauz ends the hand as soon as the dealer has chosen; Feuer goes first.
      const active = activePlayers(s)
      const fire = active.filter(x => scoreHand(x.hand).kind === 'feuer')
      if (fire.length > 0) return endHand(s, 'feuer', [fire[0].id], ctx)
      const schnauz = active.filter(x => scoreHand(x.hand).kind === 'schnauz')
      if (schnauz.length > 0) return endHand(s, 'schnauz', schnauz.map(x => x.id), ctx)
      s.phase = 'turn'
      giveTurn(s, nextActive(s, p.id), ctx)
      return
    }
    case 'swapOne': {
      const gave = p.hand[action.handIndex]
      const took = s.middle[action.middleIndex]
      p.hand[action.handIndex] = took
      s.middle[action.middleIndex] = gave
      s.shoveRun = 0
      emit(s, { type: 'swapOne', player: p.id, gave, took, middleIndex: action.middleIndex })
      return afterSwap(s, p, ctx)
    }
    case 'swapAll': {
      const gave = p.hand
      const took = s.middle
      p.hand = took
      s.middle = gave
      s.shoveRun = 0
      emit(s, { type: 'swapAll', player: p.id, gave: [...gave], took: [...took] })
      return afterSwap(s, p, ctx)
    }
    case 'shove':
      p.shoves++
      s.shoveRun++
      emit(s, { type: 'shove', player: p.id })
      if (s.shoveRun >= activePlayers(s).length) {
        s.discard.push(...s.middle)
        s.middle = s.deck.splice(0, 3)
        s.shoveRun = 0
        emit(s, { type: 'newMiddle', middle: [...s.middle] })
      }
      return finishTurn(s, p, ctx)
    case 'knock':
      s.knockedBy = p.id
      s.shoveRun = 0
      emit(s, { type: 'knock', player: p.id })
      return finishTurn(s, p, ctx)
    case 'stay':
      emit(s, { type: 'stay', player: p.id })
      return finishTurn(s, p, ctx)
  }
}

function afterSwap(s: RoundState, p: GoPlayer, ctx: Ctx) {
  const { kind } = scoreHand(p.hand)
  if (kind === 'feuer' || kind === 'schnauz') {
    p.turns++
    return endHand(s, kind, [p.id], ctx)
  }
  finishTurn(s, p, ctx)
}

function giveTurn(s: RoundState, p: GoPlayer, ctx: Ctx) {
  s.turn = p.id
  s.deadline = ctx.now + turnMs(p)
}

function finishTurn(s: RoundState, p: GoPlayer, ctx: Ctx) {
  p.turns++
  const next = nextActive(s, p.id)
  // After a knock everybody else has exactly one more turn.
  if (s.knockedBy === next.id) return endHand(s, 'knock', [next.id], ctx)
  giveTurn(s, next, ctx)
}

function endHand(s: RoundState, reason: HandResult['reason'], by: string[], ctx: Ctx) {
  const active = activePlayers(s)
  const scores = Object.fromEntries(active.map(p => [p.id, scoreHand(p.hand)]))
  const lowest = Math.min(...active.map(p => scores[p.id].points))
  const losers = reason === 'feuer' ? active.filter(p => p.id !== by[0]) : active.filter(p => scores[p.id].points === lowest)
  const goingOut = losers.filter(p => p.lives === 0)
  const replay = goingOut.length === active.length

  if (reason === 'feuer') s.fires.push({ playerId: by[0], at: ctx.now })
  if (!replay) {
    for (const p of losers) {
      if (p.lives === 0) p.out = true
      else p.lives--
    }
  }
  const out = replay ? [] : goingOut.map(p => p.id)
  if (out.length > 0) {
    s.firstOut ??= pickFirstOut(out, clockwiseAfter(s, s.dealer).map(p => p.id))
    // Same as at the real table: the final is reached when somebody going out leaves two.
    const left = activePlayers(s)
    if (left.length === 2) s.reachedFinal = left.map(p => p.id)
  }

  s.result = {
    reason,
    by,
    hands: Object.fromEntries(active.map(p => [p.id, [...p.hand]])),
    scores,
    losers: replay ? [] : losers.map(p => p.id),
    out,
    replay,
  }
  s.turn = null
  emit(s, { type: 'handEnd', result: s.result })

  const left = activePlayers(s)
  if (left.length === 1) {
    s.phase = 'finished'
    s.winner = left[0].id
    s.endedAt = ctx.now
    s.deadline = null
    if (!s.reachedFinal.includes(s.winner)) s.reachedFinal.push(s.winner)
    emit(s, { type: 'roundEnd', winner: s.winner })
  } else {
    s.phase = 'handover'
    s.deadline = ctx.now + HANDOVER_MS
  }
}

// ---------- Time ----------

/**
 * The deadline has passed: moves for whoever is due (or deals the next hand).
 * Schieben if still allowed, else klopfen, after a knock keep the hand. The dealer
 * looks at the first packet if needed and keeps the one looked at.
 */
export function applyTimeout(state: RoundState, ctx: Ctx): StepResult {
  if (state.deadline === null) return fail('wrongPhase')
  if (ctx.now < state.deadline) return fail('tooEarly')
  if (state.phase === 'handover') return startNextHand(state, ctx)
  const s = clone(state)
  const p = get(s, toMove(s)!)
  p.missed++
  if (p.missed >= AWAY_AFTER) p.away = true
  if (s.phase === 'dealer') {
    if (s.packets!.viewed === null) perform(s, p, { type: 'look', packet: 0 }, ctx)
    perform(s, p, { type: 'keep' }, ctx)
  } else {
    const type = (['shove', 'knock', 'stay'] as const).find(t => whyNot(s, p, t) === null)!
    perform(s, p, { type }, ctx)
  }
  return { ok: true, state: s }
}

/** The player is back: no more automatic moves, and full time if it is their turn. */
export function markPresent(state: RoundState, playerId: string, ctx: Ctx): RoundState {
  const p = state.players.find(x => x.id === playerId)
  if (!p || (!p.away && p.missed === 0)) return state
  const s = clone(state)
  const me = get(s, playerId)
  me.away = false
  me.missed = 0
  if (toMove(s) === playerId) s.deadline = ctx.now + TURN_MS
  return s
}
