/**
 * Schnauz Go: turns a finished round into the rows the statistics are built from,
 * with the same fields as a round tracked at the real table (hooks/useSession endRound).
 */
import { calculateBalances } from '../game-logic.ts'
import type { RoundState } from './engine.ts'

export type RoundRecord = {
  round: {
    go_round_id: string
    stake: number
    player_count: number
    winner_id: string
    started_at: string
    ended_at: string
    status: 'completed'
  }
  players: {
    player_id: string
    is_active: boolean
    was_revived: boolean
    was_first_eliminated: boolean
    reached_final: boolean
    is_winner: boolean
    balance_change: number
    revives_given: number
  }[]
  fires: { player_id: string; created_at: string }[]
}

export function toRoundRecord(s: RoundState): RoundRecord {
  if (s.phase !== 'finished' || !s.winner || s.endedAt === null) throw new Error('Die Runde ist noch nicht zu Ende')
  const { winnerGain, loserLoss } = calculateBalances(s.players.length, s.stake)
  return {
    round: {
      go_round_id: s.id,
      stake: s.stake,
      player_count: s.players.length,
      winner_id: s.winner,
      started_at: new Date(s.startedAt).toISOString(),
      ended_at: new Date(s.endedAt).toISOString(),
      status: 'completed',
    },
    players: s.players.map(p => ({
      player_id: p.id,
      is_active: p.id === s.winner,
      was_revived: false, // online nobody comes back
      was_first_eliminated: p.id === s.firstOut,
      reached_final: s.reachedFinal.includes(p.id),
      is_winner: p.id === s.winner,
      balance_change: p.id === s.winner ? winnerGain : loserLoss,
      revives_given: 0,
    })),
    fires: s.fires.map(f => ({ player_id: f.playerId, created_at: new Date(f.at).toISOString() })),
  }
}
