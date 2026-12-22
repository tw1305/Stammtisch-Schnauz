'use client'

import PlayingCard, { CARD_RATIO } from './PlayingCard'
import { FLIGHT_MS, type Flight } from './useCardFlights'

function FlyingCard({ f }: { f: Flight }) {
  const start = (el: HTMLDivElement | null) => {
    if (!el || el.dataset.started) return
    el.dataset.started = '1'
    const dx = f.to.x - f.from.x
    const dy = f.to.y - f.from.y
    const s = f.to.w / f.from.w
    el.animate(
      [
        { transform: 'translate(-50%, -50%)', opacity: 1 },
        { transform: `translate(calc(-50% + ${dx * 0.55}px), calc(-50% + ${dy * 0.55 - 18}px)) scale(${((1 + s) / 2) * 1.12}) rotate(${dx > 0 ? 7 : -7}deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(${s})`, opacity: 1 },
      ],
      { duration: FLIGHT_MS, delay: f.delay, easing: 'cubic-bezier(0.35, 0.7, 0.3, 1)', fill: 'both' }
    )
  }
  return (
    <div
      ref={start}
      className="absolute drop-shadow-lg"
      style={{ left: f.from.x, top: f.from.y, width: f.from.w, height: f.from.w * CARD_RATIO, transform: 'translate(-50%, -50%)', opacity: 0 }}
    >
      <PlayingCard card={f.card} />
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
