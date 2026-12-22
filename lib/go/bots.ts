/** Schnauz Go: computer players for the test mode. They only ever get their own view. */
import { scoreHand, type Card } from './cards.ts'
import type { GoAction } from './engine.ts'
import type { RandomInt } from './random.ts'
import type { RoundView } from './view.ts'

export type BotLevel = 'einfach' | 'normal'

const points = (cards: Card[]) => scoreHand(cards).points

/** The bot's next move, or null if it isn't its turn. */
export function botMove(v: RoundView, level: BotLevel, random: RandomInt): GoAction | null {
  if (v.legal.length === 0) return null
  if (v.legal.includes('look')) return { type: 'look', packet: random(2) as 0 | 1 }
  if (v.legal.includes('keep')) {
    if (level === 'einfach') return { type: random(2) ? 'keep' : 'lay' }
    // An average packet is worth about 18: below that the unseen one is the better bet.
    return { type: points(v.packets!.seen!) >= 19 ? 'keep' : 'lay' }
  }
  return level === 'einfach' ? randomMove(v, random) : goodMove(v, random)
}

function randomMove(v: RoundView, random: RandomInt): GoAction {
  const type = v.legal[random(v.legal.length)]
  if (type === 'swapOne') return { type, handIndex: random(3), middleIndex: random(3) }
  return { type } as GoAction
}

type Swap = { action: GoAction; points: number }

function swaps(v: RoundView): Swap[] {
  const out: Swap[] = [{ action: { type: 'swapAll' }, points: points(v.middle) }]
  for (let h = 0; h < 3; h++) {
    for (let m = 0; m < 3; m++) {
      const cards = v.hand.map((c, i) => (i === h ? v.middle[m] : c))
      out.push({ action: { type: 'swapOne', handIndex: h, middleIndex: m }, points: points(cards) })
    }
  }
  return out.sort((a, b) => b.points - a.points)
}

function goodMove(v: RoundView, random: RandomInt): GoAction {
  const now = v.score!.points
  const best = swaps(v)[0]
  if (v.knockedBy) return best.points > now ? best.action : { type: 'stay' }

  const me = v.players.find(p => p.id === v.me)!
  const active = v.players.filter(p => !p.out).length
  // Only the lowest hand loses, so more opponents allow an earlier knock; patience shrinks every lap.
  const enough = Math.max(17, 28 - Math.min(active, 5) - 1.5 * me.turns)
  if (v.legal.includes('knock') && now >= enough && best.points < 30) return { type: 'knock' }
  if (best.points > now) return best.action
  if (v.legal.includes('shove')) return { type: 'shove' }
  if (v.legal.includes('knock') && (now >= 17 || random(3) === 0)) return { type: 'knock' }
  return best.action
}
