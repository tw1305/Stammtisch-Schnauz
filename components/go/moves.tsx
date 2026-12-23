import type { Card } from '@/lib/go/cards'
import type { GoEvent } from '@/lib/go/engine'
import type { RoundView } from '@/lib/go/view'

/** One colour per move: on the buttons, in the announcement and at the player's seat. */
export const MOVE_COLOR = {
  swapOne: '#2E6B3A',
  swapAll: '#1C5D94',
  shove: '#A35A00',
  knock: '#B3261E',
  stay: '#5F5546',
} as const
export type Move = keyof typeof MOVE_COLOR

/** Short form at the seat. */
export const MOVE_SHORT: Record<Move, string> = {
  swapOne: 'tauscht 1', swapAll: 'tauscht 3', shove: 'schiebt', knock: '✊ klopft', stay: 'behält',
}

export type MoveEvent = Extract<GoEvent, { type: Move }>
export const isMove = (e: GoEvent): e is MoveEvent => e.type in MOVE_COLOR

/** Feuer and Schnauz are thrown into the middle instead of being picked up. */
export const isThrown = (r: { reason: string } | null | undefined) => r?.reason === 'feuer' || r?.reason === 'schnauz'

/** The cards with which this player's last swap completed Feuer or Schnauz (none if it was dealt). */
export function takenCards(view: Pick<RoundView, 'log'>, playerId: string): Card[] {
  const last = view.log.findLast(e => e.type === 'swapOne' || e.type === 'swapAll')
  if (!last || last.player !== playerId) return []
  return last.type === 'swapOne' ? [last.took] : last.took
}
