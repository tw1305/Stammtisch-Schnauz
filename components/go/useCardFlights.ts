'use client'

import { useCallback, useState } from 'react'
import { animationsEnabled, reducedMotion } from '@/lib/feedback'
import type { Card } from '@/lib/go/cards'
import type { GoEvent } from '@/lib/go/engine'

type Spot = { x: number; y: number; w: number }
export type Flight = { id: number; card: Card | null; from: Spot; to: Spot; delay: number }

/** Slow enough to follow with the eye; globals.css (go-card-in) waits just as long. */
export const FLIGHT_MS = 1400
let nextId = 0

/**
 * Cards flying between the places on screen. Places are found by their data-go
 * attribute: seat-<player>, mid-<0..2>, hand (own cards), own-<0..2> (one own card).
 */
export function useCardFlights(root: React.RefObject<HTMLElement | null>, me: string | null) {
  const [flights, setFlights] = useState<Flight[]>([])

  const fly = useCallback((e: GoEvent, playersInOrder: string[], myHand: Card[], throwing: string[]) => {
    const box = root.current
    if (!box || !animationsEnabled() || reducedMotion()) return
    const spot = (name: string): Spot | null => {
      const el = box.querySelector(`[data-go="${name}"]`)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2, w: Math.min(r.width, 110) } : null
    }
    const seat = (id: string, own?: number) =>
      (id === me ? ((own === undefined ? null : spot(`own-${own}`)) ?? spot('hand')) : null) ?? spot(`seat-${id}`)
    const add: Omit<Flight, 'id'>[] = []
    const go = (card: Card | null, from: Spot | null, to: Spot | null, delay = 0) => {
      if (from && to) add.push({ card, from, to, delay })
    }
    if (e.type === 'swapOne') {
      const mid = spot(`mid-${e.middleIndex}`)
      const own = Math.max(0, myHand.indexOf(e.took))
      // Feuer or Schnauz never reaches the hand: the Showdown throws the cards into the middle.
      if (!throwing.includes(e.player)) go(e.took, mid, seat(e.player, own))
      go(e.gave, seat(e.player, own), mid)
    } else if (e.type === 'swapAll') {
      for (let i = 0; i < 3; i++) {
        if (!throwing.includes(e.player)) go(e.took[i], spot(`mid-${i}`), seat(e.player, i), i * 90)
        go(e.gave[i], seat(e.player, i), spot(`mid-${i}`), i * 90)
      }
    } else if (e.type === 'deal') {
      const from = spot(`seat-${e.dealer}`)
      playersInOrder.filter(id => id !== e.dealer).forEach((id, i) => go(null, from, seat(id), i * 80))
    } else if (e.type === 'decide') {
      for (let i = 0; i < 3; i++) go(e.kept ? null : e.middle[i], seat(e.player), spot(`mid-${i}`), i * 60)
    }
    if (add.length === 0) return
    const batch = add.map(f => ({ ...f, id: ++nextId }))
    setFlights(list => [...list, ...batch])
    const last = Math.max(...batch.map(f => f.delay)) + FLIGHT_MS
    setTimeout(() => setFlights(list => list.filter(f => !batch.some(b => b.id === f.id))), last)
  }, [root, me])

  return { flights, fly }
}
