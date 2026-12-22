'use client'

import { useLayoutEffect, useRef } from 'react'
import { animationsEnabled, reducedMotion } from '@/lib/feedback'
import type { Card } from '@/lib/go/cards'
import type { RoundView } from '@/lib/go/view'
import PlayingCard, { CARD_RATIO, CardTag } from './PlayingCard'

/** Time until all three cards lie in the middle. */
export const THROW_MS = 1500

/** One card thrown from the seat, the hand or its place in the middle onto the table. */
function ThrownCard({ card, from, index, width }: { card: Card; from: string[]; index: number; width: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const angle = (index - 1) * 11
  const rest = `translate(${(index - 1) * width * 0.8}px, ${index === 1 ? -width * 0.06 : 0}px) rotate(${angle}deg)`
  const source = from.join('|')
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !animationsEnabled() || reducedMotion()) return
    const start = source.split('|').map(n => document.querySelector(`[data-go="${n}"]`)?.getBoundingClientRect()).find(r => r && r.width > 0)
    const home = el.parentElement!.getBoundingClientRect()
    if (!start) return
    const dx = start.left + start.width / 2 - (home.left + home.width / 2)
    const dy = start.top + start.height / 2 - (home.top + home.height / 2)
    const anim = el.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) rotate(${angle - 200}deg) scale(0.6)`, opacity: 0 },
        { transform: `translate(${dx * 0.85}px, ${dy * 0.85}px) rotate(${angle - 150}deg) scale(0.8)`, opacity: 1, offset: 0.12 },
        { transform: `${rest} scale(1.35)`, opacity: 1, offset: 0.72 },
        { transform: `${rest} scale(0.95)`, opacity: 1, offset: 0.88 },
        { transform: `${rest} scale(1)`, opacity: 1 },
      ],
      { duration: 800, delay: 250 + index * 220, easing: 'cubic-bezier(0.3, 0.6, 0.4, 1)', fill: 'backwards' }
    )
    return () => anim.cancel()
  }, [source, angle, rest, index])
  return (
    <div ref={ref} className="absolute inset-0 drop-shadow-[0_8px_10px_rgba(0,0,0,0.55)]" style={{ transform: rest }}>
      <PlayingCard card={card} />
      <CardTag card={card} width={width} />
    </div>
  )
}

/** Feuer or Schnauz: the player throws all three cards into the middle, face up for everybody. */
export default function Showdown({ view, nameOf, cardWidth }: { view: RoundView; nameOf: (id: string) => string; cardWidth: number }) {
  const r = view.result!
  const several = r.by.length > 1
  const width = cardWidth * (several ? 0.6 : 1.12)
  const last = view.log.findLast(e => e.type === 'swapOne' || e.type === 'swapAll')
  /** Where the card lay before: cards just taken go straight from their place in the middle. */
  const origin = (id: string, card: Card, i: number): string[] => {
    const seat = id === view.me ? [`own-${i}`, 'hand', `seat-${id}`] : [`seat-${id}`]
    if (last && last.player === id) {
      if (last.type === 'swapOne' && last.took === card) return [`mid-${last.middleIndex}`]
      if (last.type === 'swapAll') return [`mid-${last.took.indexOf(card)}`]
    }
    return seat
  }
  return (
    <div className="relative flex flex-col items-center">
      <div className="flex flex-wrap justify-center" style={{ gap: cardWidth * 0.18 }}>
        {r.by.map(id => (
          <div key={id} className="flex flex-col items-center gap-3" style={{ width: width * 2.8 }}>
            <div className="relative" style={{ width, height: width * CARD_RATIO }}>
              {r.hands[id].map((c, i) => <ThrownCard key={c} card={c} index={i} width={width} from={origin(id, c, i)} />)}
            </div>
            {several && <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold leading-none text-[#23201A] shadow">{nameOf(id)}</span>}
          </div>
        ))}
      </div>
      <span
        className="go-stamp absolute top-full whitespace-nowrap font-[family-name:var(--font-display)] font-black leading-none text-white"
        style={{
          fontSize: cardWidth * 0.52, marginTop: cardWidth * (several ? 0.1 : 0.24), animationDelay: `${THROW_MS - 250}ms`,
          textShadow: `0 0 14px ${r.reason === 'feuer' ? '#FF5A00' : '#D99A00'}, 0 0 4px #000, 0 3px 0 ${r.reason === 'feuer' ? '#8E1B00' : '#6B4600'}`,
        }}
      >
        {r.reason === 'feuer' ? 'FEUER!' : 'SCHNAUZ!'}
      </span>
    </div>
  )
}
