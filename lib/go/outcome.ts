/** Schnauz Go: streak and milestones for the result screen, from the values before the round. */
import { applyRound, EMPTY_TOTALS, findMilestones, type PlayerMilestones } from '../milestones'
import type { TableTotals } from '../stats'
import type { RoundRecord } from './record'

/** What the round result screen shows; fixed when the round ends. */
export type Outcome = { winnerStreak: number; milestones: PlayerMilestones[] }

export function roundOutcome(rec: RoundRecord, totals: Map<string, TableTotals>, balances: Record<string, number>, name: (id: string) => string): Outcome {
  const milestones: PlayerMilestones[] = []
  for (const p of rec.players) {
    const before = { ...EMPTY_TOTALS, ...totals.get(p.player_id), balance: balances[p.player_id] ?? 0 }
    const after = applyRound(before, {
      won: p.is_winner, firstOut: p.was_first_eliminated, revived: false, revivesGiven: 0,
      fires: rec.fires.filter(f => f.player_id === p.player_id).length, balanceChange: p.balance_change,
    })
    const items = findMilestones(before, after)
    if (items.length > 0) milestones.push({ playerId: p.player_id, name: name(p.player_id), items })
  }
  return { winnerStreak: (totals.get(rec.round.winner_id)?.streak ?? 0) + 1, milestones }
}
