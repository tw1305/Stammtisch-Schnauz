'use client'

import PlayingCard, { CARD_RADIUS, CARD_RATIO } from './PlayingCard'
import { FLIGHT_MS, GLIDE, type Flight } from './useCardFlights'

/** Moves to the other player and fades out there, so its end isn't noticed. */
function FlyingCard({ f }: { f: Flight }) {
  const start = (el: HTMLDivElement | null) => {
    if (!el || el.dataset.started) return
    el.dataset.started = '1'
    const timing = { duration: FLIGHT_MS, delay: f.delay, fill: 'both' as const }
    el.animate(
      [
        { transform: 'translate(-50%, -50%)' },
        { transform: `translate(calc(-50% + ${f.to.x - f.from.x}px), calc(-50% + ${f.to.y - f.from.y}px)) scale(${f.to.w / f.from.w}) rotate(${f.to.x > f.from.x ? 8 : -8}deg)` },
      ],
      { ...timing, easing: GLIDE }
    )
    el.animate([{ opacity: 1 }, { opacity: 1, offset: 0.68 }, { opacity: 0, offset: 0.92 }, { opacity: 0 }], timing)
    el.firstElementChild!.animate([{ scale: '1' }, { scale: '1.12' }, { scale: '1' }], { duration: FLIGHT_MS, delay: f.delay, easing: 'ease-in-out' })
  }
  return (
    <div ref={start} className="absolute will-change-transform" style={{ left: f.from.x, top: f.from.y, width: f.from.w, height: f.from.w * CARD_RATIO, transform: 'translate(-50%, -50%)' }}>
      <div className="h-full w-full" style={{ borderRadius: CARD_RADIUS, boxShadow: '0 5px 12px rgba(0,0,0,0.45)' }}><PlayingCard card={f.card} /></div>
    </div>
  )
}

export default function CardFlights({ flights }: { flights: Flight[] }) {
  return (
    <div className="fixed inset-0 z-[55] pointer-events-none" aria-hidden="true">
      {flights.map(f => <FlyingCard key={f.id} f={f} />)}
    </div>
  )
}
