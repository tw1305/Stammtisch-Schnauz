/** Schnauz Go: what one player is allowed to see. Only this may leave the server. */
import { scoreHand, type Card, type Score } from './cards.ts'
import { legalActions, type ActionType, type GoEvent, type HandResult, type Phase, type RoundState } from './engine.ts'

export type PlayerView = {
  id: string
  lives: number
  out: boolean
  away: boolean
  turns: number
  shoves: number
  /** Number of cards held; the cards themselves only for yourself. */
  cards: number
}

export type RoundView = {
  id: string
  me: string | null
  stake: number
  players: PlayerView[]
  dealer: string
  phase: Phase
  turn: string | null
  handNo: number
  middle: Card[]
  deckCount: number
  packets: { viewed: 0 | 1 | null; seen: Card[] | null } | null
  knockedBy: string | null
  deadline: number | null
  result: HandResult | null
  winner: string | null
  hand: Card[]
  score: Score | null
  legal: ActionType[]
  log: GoEvent[]
}

/** `playerId` null: spectator. Players who are out see what spectators see. */
export function viewFor(s: RoundState, playerId: string | null): RoundView {
  const me = s.players.find(p => p.id === playerId) ?? null
  const hand = me && !me.out ? [...me.hand] : []
  const isDealer = !!me && !me.out && me.id === s.dealer
  return {
    id: s.id,
    me: me?.id ?? null,
    stake: s.stake,
    players: s.players.map(p => ({
      id: p.id, lives: p.lives, out: p.out, away: p.away, turns: p.turns, shoves: p.shoves,
      cards: p.out ? 0 : s.packets && p.id === s.dealer ? 6 : p.hand.length,
    })),
    dealer: s.dealer,
    phase: s.phase,
    turn: s.turn,
    handNo: s.handNo,
    middle: [...s.middle],
    deckCount: s.deck.length,
    packets: s.packets && {
      viewed: s.packets.viewed,
      seen: isDealer && s.packets.viewed !== null ? [...s.packets.cards[s.packets.viewed]] : null,
    },
    knockedBy: s.knockedBy,
    deadline: s.deadline,
    result: s.result, // face up for everybody once the hand is over
    winner: s.winner,
    hand,
    score: hand.length === 3 ? scoreHand(hand) : null,
    legal: me ? legalActions(s, me.id) : [],
    log: [...s.log], // events never contain hidden cards (see GoEvent)
  }
}
