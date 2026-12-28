'use client'

import { useLayoutEffect, useRef } from 'react'
import { animationsEnabled, reducedMotion } from '@/lib/feedback'
import type { Card } from '@/lib/go/cards'
import type { RoundView } from '@/lib/go/view'
import { takenCards } from './moves'
import PlayingCard, { CARD_RADIUS, CARD_RATIO } from './PlayingCard'
import { GLIDE } from './useCardFlights'

const MOVE_MS = 950
/** The missing card waits, glowing, in its place in the middle until the cards from the hand lie there. */
const JOIN_AT = 1300
/** Time until all three cards lie together. */
export const THROW_MS = JOIN_AT + MOVE_MS + 50

type Placed = { card: Card; from: string[]; x: number; angle: number; delay: number; taken: boolean }

/** One card on its way from the seat, the hand or its place in the middle. */
function ThrownCard({ p, width }: { p: Placed; width: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const rest = `translateX(${p.x * width}px) rotate(${p.angle}deg)`
  const source = p.from.join('|')
  const { delay, taken } = p
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || !animationsEnabled() || reducedMotion()) return
    const place = source.split('|').map(n => document.querySelector<HTMLElement>(`[data-go="${n}"]`)).find(x => x && x.offsetWidth > 0)
    const start = place?.getBoundingClientRect()
    const home = el.parentElement!.getBoundingClientRect()
    if (!place || !start) return
    const seat = source.startsWith('seat')
    const dx = start.left + start.width / 2 - (home.left + home.width / 2)
    const dy = start.top + start.height / 2 - (home.top + home.height / 2)
    const scale = seat ? 0.4 : place.offsetWidth / home.width
    const timing = { duration: MOVE_MS, delay, fill: 'backwards' as const }
    const move = el.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${scale}) rotate(${taken ? 0 : seat ? -25 : Number(place.dataset.angle ?? 0)}deg)` }, { transform: rest }], { ...timing, easing: GLIDE })
    const show = seat ? el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 1 }], timing) : null
    const lift = el.firstElementChild!.animate([{ scale: '1' }, { scale: '1.16' }, { scale: '1' }], { duration: MOVE_MS, delay, easing: 'ease-in-out' })
    return () => {
      move.cancel()
      show?.cancel()
      lift.cancel()
    }
  }, [source, rest, delay, taken])
  return (
    <div ref={ref} className="absolute inset-0" style={{ transform: rest, zIndex: taken ? 2 : 1 }}>
      <div
        className={`h-full w-full ${taken ? 'go-missing' : ''}`}
        style={{ borderRadius: CARD_RADIUS, boxShadow: taken ? '0 0 0 4px #FFC93C, 0 0 26px 8px rgba(255,201,60,0.85), 0 8px 14px rgba(0,0,0,0.5)' : '0 8px 14px rgba(0,0,0,0.55)' }}
      >
        <PlayingCard card={p.card} />
      </div>
    </div>
  )
}

function Label({ children, x, width, gold = false, delay }: { children: string; x: number; width: number; gold?: boolean; delay: number }) {
  return (
    <span className="absolute bottom-full left-1/2 z-10" style={{ transform: `translateX(calc(-50% + ${x * width}px))`, marginBottom: 10 }}>
      <span
        className={`go-label block whitespace-nowrap rounded-full border-2 border-white px-2.5 py-1 text-xs font-extrabold leading-none shadow-lg ${gold ? 'bg-[#FFC93C] text-[#3D2A00]' : 'bg-[#23201A] text-white'}`}
        style={{ animationDelay: `${delay}ms` }}
      >
        {children}
      </span>
    </span>
  )
}

/**
 * Feuer or Schnauz: the player throws the cards into the middle, face up for everybody. If a card from
 * the middle completed it, the two from the hand lie together and the missing one joins them, in gold.
 */
export default function Showdown({ view, nameOf, cardWidth }: { view: RoundView; nameOf: (id: string) => string; cardWidth: number }) {
  const r = view.result!
  const several = r.by.length > 1
  const width = cardWidth * (several ? 0.6 : 1.02)
  const last = view.log.findLast(e => e.type === 'swapOne' || e.type === 'swapAll')

  const place = (id: string): { cards: Placed[]; joined: boolean; all: boolean } => {
    const taken = takenCards(view, id)
    const from = (card: Card, i: number): string[] =>
      taken.includes(card) ? [`mid-${last?.type === 'swapOne' ? last.middleIndex : taken.indexOf(card)}`]
        : id === view.me ? [`own-${i}`, 'hand', `seat-${id}`] : [`seat-${id}`]
    const hand = r.hands[id].map((card, i) => ({ card, from: from(card, i), taken: taken.includes(card) }))
    if (taken.length !== 1) return { all: taken.length === 3, joined: false, cards: hand.map((c, i) => ({ ...c, taken: false, x: (i - 1) * 0.8, angle: (i - 1) * 9, delay: 150 + i * 200 })) }
    const own = hand.filter(c => !c.taken)
    return {
      all: false, joined: true,
      cards: [
        ...own.map((c, i) => ({ ...c, x: i === 0 ? -1.06 : -0.4, angle: i === 0 ? -6 : 3, delay: 100 + i * 200 })),
        { ...hand.find(c => c.taken)!, x: 1, angle: 0, delay: JOIN_AT },
      ],
    }
  }

  return (
    <div className="relative flex flex-col items-center">
      <div className="flex flex-wrap justify-center" style={{ gap: cardWidth * 0.18 }}>
        {r.by.map(id => {
          const { cards, joined, all } = place(id)
          return (
            <div key={id} className="flex flex-col items-center gap-3" style={{ width: width * 2.8 }}>
              <div className="relative" style={{ width, height: width * CARD_RATIO }}>
                {cards.map(p => <ThrownCard key={p.card} p={p} width={width} />)}
                {joined ? (
                  <>
                    <Label x={-0.73} width={width} delay={1000}>auf der Hand</Label>
                    <Label x={1} width={width} delay={JOIN_AT + 500} gold>aus der Mitte</Label>
                    <span className="absolute left-1/2 top-1/2 z-10" style={{ transform: `translate(calc(-50% + ${width * 0.3}px), -50%)` }}>
                      <span className="go-label flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-[#FFC93C] text-2xl font-black leading-none text-[#3D2A00] shadow-lg" style={{ animationDelay: `${JOIN_AT + 700}ms` }}>+</span>
                    </span>
                  </>
                ) : !several && <Label x={0} width={width} delay={1200} gold={all}>{all ? 'alle drei aus der Mitte' : 'schon beim Austeilen'}</Label>}
              </div>
              {several && <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold leading-none text-[#23201A] shadow">{nameOf(id)}</span>}
            </div>
          )
        })}
      </div>
      <span
        className="go-stamp absolute top-full z-10 whitespace-nowrap font-[family-name:var(--font-display)] font-black leading-none text-white"
        style={{
          fontSize: cardWidth * 0.52, marginTop: cardWidth * (several ? 0.1 : -0.42), animationDelay: `${THROW_MS - 250}ms`,
          textShadow: `0 0 14px ${r.reason === 'feuer' ? '#FF5A00' : '#D99A00'}, 0 0 4px #000, 0 3px 0 ${r.reason === 'feuer' ? '#8E1B00' : '#6B4600'}`,
        }}
      >
        {r.reason === 'feuer' ? 'FEUER!' : 'SCHNAUZ!'}
      </span>
    </div>
  )
}
