import PlayingCard, { CARD_RADIUS, CARD_RATIO } from './PlayingCard'

/**
 * The three cards a player holds, face down and fanned out, peeking out from behind the portrait.
 * `angle`: direction in degrees, 0 is straight up; it points towards the inside of the table.
 */
export default function CardFan({ size, angle }: { size: number; angle: number }) {
  const w = size * 0.44
  const h = w * CARD_RATIO
  return (
    <span className="pointer-events-none absolute left-1/2 top-1/2" role="img" aria-label="Spielt mit drei Karten">
      {[-17, 0, 17].map(a => (
        <span
          key={a}
          className="absolute"
          style={{
            width: w, height: h, left: -w / 2, top: -h / 2, borderRadius: CARD_RADIUS,
            transform: `rotate(${angle + a}deg) translateY(${-size * 0.62}px)`, boxShadow: '0 0 0 0.75px rgba(35,32,26,0.55), 0 2px 5px rgba(0,0,0,0.5)',
          }}
        >
          <PlayingCard card={null} />
        </span>
      ))}
    </span>
  )
}
