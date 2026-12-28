'use client'

import { useCallback, useState } from 'react'
import { animationsEnabled, reducedMotion } from '@/lib/feedback'
import type { Card } from '@/lib/go/cards'
import type { GoEvent } from '@/lib/go/engine'

type Spot = { x: number; y: number; w: number; angle?: number }
/** A card on its way to another player, where it disappears into the hand. */
export type Flight = { id: number; card: Card | null; from: Spot; to: Spot; delay: number }

export const FLIGHT_MS = 1150
/** Leaves gently and settles softly; one single movement without a corner in between. */
export const GLIDE = 'cubic-bezier(0.45, 0.05, 0.15, 1)'
/** Card size at a player's portrait, relative to the open cards. */
const AT_SEAT = 0.4
let nextId = 0

/**
 * Cards moving between the places on screen. Places are found by their data-go attribute:
 * seat-<player>, mid-<0..2>, hand (own cards), own-<0..2> (one own card).
 *
 * A card that stays visible (in the middle or in my hand) is moved itself, from where it came
 * from to its place. So nothing has to be swapped at the end, which used to look like a jerk.
 */
export function useCardFlights(root: React.RefObject<HTMLElement | null>, me: string | null) {
  const [flights, setFlights] = useState<Flight[]>([])

  const fly = useCallback((e: GoEvent, playersInOrder: string[], myHand: Card[], throwing: string[]) => {
    const box = root.current
    if (!box || !animationsEnabled() || reducedMotion()) return
    const find = (name: string) => box.querySelector<HTMLElement>(`[data-go="${name}"]`)
    const spot = (name: string): Spot | null => {
      const el = find(name)
      const r = el?.getBoundingClientRect()
      // The cards in my hand are tilted: their centre stays, but the width has to be the untilted one.
      return el && r && r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: el.offsetWidth, angle: Number(el.dataset.angle ?? 0) } : null
    }
    const cardSize = spot('mid-0')?.w ?? 60

    /** The card lying in `place` arrives there from `from`. */
    const arrive = (place: string, from: Spot | null, delay = 0) => {
      const host = find(place)
      const card = host?.querySelector<HTMLElement>('[data-card]')
      const to = spot(place)
      if (!host || !card || !to || !from) return
      const seat = from.w === 0
      // Directions inside a tilted place are tilted as well.
      const a = ((to.angle ?? 0) * Math.PI) / 180
      const dx = from.x - to.x
      const dy = from.y - to.y
      const turn = (seat ? (dx < 0 ? -8 : 8) : (from.angle ?? 0)) - (to.angle ?? 0)
      const timing = { duration: FLIGHT_MS, delay, fill: 'backwards' as const }
      const move = card.animate(
        [
          { transform: `translate(${dx * Math.cos(a) + dy * Math.sin(a)}px, ${dy * Math.cos(a) - dx * Math.sin(a)}px) scale(${seat ? (AT_SEAT * cardSize) / to.w : from.w / to.w}) rotate(${turn}deg)` },
          { transform: 'none' },
        ],
        { ...timing, easing: GLIDE }
      )
      if (seat) card.animate([{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 1 }], timing)
      card.firstElementChild?.animate([{ scale: '1' }, { scale: '1.12' }, { scale: '1' }], { duration: FLIGHT_MS, delay, easing: 'ease-in-out' })
      host.style.zIndex = '30'
      const settle = () => { host.style.zIndex = '' }
      move.onfinish = settle
      move.oncancel = settle
    }
    /** Portraits have no card size of their own. */
    const seat = (id: string): Spot | null => {
      const s = spot(`seat-${id}`)
      return s && { ...s, w: 0 }
    }
    const away: Omit<Flight, 'id'>[] = []
    const leave = (card: Card | null, from: Spot | null, player: string, delay = 0) => {
      const to = seat(player)
      if (from && to) away.push({ card, from: from.w === 0 ? { ...from, w: AT_SEAT * cardSize } : from, to: { ...to, w: AT_SEAT * cardSize }, delay })
    }

    if (e.type === 'swapOne' || e.type === 'swapAll') {
      const mine = e.player === me
      const pairs = e.type === 'swapOne'
        ? [{ mid: e.middleIndex, own: Math.max(0, myHand.indexOf(e.took)), took: e.took }]
        : e.took.map((took, i) => ({ mid: i, own: i, took }))
      // Both places are measured before anything moves.
      const spots = pairs.map(p => ({ mid: spot(`mid-${p.mid}`), own: mine ? spot(`own-${p.own}`) : seat(e.player) }))
      pairs.forEach((p, i) => {
        const delay = i * 110
        arrive(`mid-${p.mid}`, spots[i].own, delay)
        // Feuer or Schnauz never reaches the hand: the Showdown throws the cards into the middle.
        if (throwing.includes(e.player)) return
        if (mine) arrive(`own-${p.own}`, spots[i].mid, delay)
        else leave(p.took, spots[i].mid, e.player, delay)
      })
    } else if (e.type === 'deal') {
      const from = seat(e.dealer)
      playersInOrder.filter(id => id !== e.dealer).forEach((id, i) => {
        if (id === me) for (let k = 0; k < 3; k++) arrive(`own-${k}`, from, i * 90 + k * 110)
        else leave(null, from, id, i * 90)
      })
    } else if (e.type === 'decide') {
      for (let i = 0; i < 3; i++) arrive(`mid-${i}`, e.player === me ? spot('hand') && { ...spot('hand')!, w: cardSize, angle: 0 } : seat(e.player), i * 110)
    } else if (e.type === 'newMiddle') {
      for (let i = 0; i < 3; i++) {
        const s = spot(`mid-${i}`)
        arrive(`mid-${i}`, s && { x: s.x, y: s.y - s.w * 1.2, w: 0 }, 500 + i * 130)
      }
    }
    if (away.length === 0) return
    const batch = away.map(f => ({ ...f, id: ++nextId }))
    setFlights(list => [...list, ...batch])
    setTimeout(() => setFlights(list => list.filter(f => !batch.some(b => b.id === f.id))), Math.max(...batch.map(f => f.delay)) + FLIGHT_MS + 50)
  }, [root, me])

  return { flights, fly }
}
