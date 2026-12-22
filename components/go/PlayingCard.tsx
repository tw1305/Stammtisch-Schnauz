import { RANK_NAMES, SUIT_NAMES, cardName, rankOf, suitOf, type Card, type Rank, type Suit } from '@/lib/go/cards'

/** Ink of the corner index; the suits also differ clearly in shape, not only in colour. */
const INK: Record<Suit, string> = { E: '#5A3413', G: '#1F6B2A', H: '#BE1E2D', S: '#A85A00' }
/** Card ground per suit, so the suit is clear at a glance even on a small phone. */
const PAPER: Record<Suit, string> = { E: '#E9D9C3', G: '#DDEFD6', H: '#FBE0DD', S: '#FFF0B0' }

/** One suit sign on its own, e.g. next to a card's name. */
export function SuitIcon({ suit, size = 14 }: { suit: Suit; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={SUIT_NAMES[suit]} className="inline-block align-[-2px]">
      <SuitSign suit={suit} x={12} y={12} size={23} />
    </svg>
  )
}

/** Suit sign drawn in a 24×24 box. */
function SuitSign({ suit, x, y, size }: { suit: Suit; x: number; y: number; size: number }) {
  const t = `translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`
  if (suit === 'H') {
    return (
      <g transform={t}>
        <path d="M12 21.5C5 16 2 12.5 2 8.2 2 5 4.3 3 7 3c2.2 0 4 1.2 5 3.2C13 4.200 14.800 3 17 3c2.700 0 5 2 5 5.200 0 4.300-3 7.800-10 13.300z" fill="#D3202F" stroke="#8E0F1B" strokeWidth="0.9" />
      </g>
    )
  }
  if (suit === 'G') {
    return (
      <g transform={t}>
        <path d="M12 1.500C16.500 6 22 9.500 22 14.200c0 3-2.300 4.900-4.900 4.900-1.700 0-3-.700-4-2L13.600 23h-3.200l.500-5.900c-1 1.300-2.300 2-4 2C4.300 19.100 2 17.200 2 14.200 2 9.500 7.500 6 12 1.500z" fill="#3E9A45" stroke="#1C5A25" strokeWidth="0.9" />
        <path d="M12 5v12M12 10l-4.500 3.500M12 10l4.500 3.500" stroke="#1C5A25" strokeWidth="0.9" fill="none" />
      </g>
    )
  }
  if (suit === 'E') {
    return (
      <g transform={t}>
        <path d="M5 11c0 6 4 11.500 7 12.500 3-1 7-6.500 7-12.500z" fill="#D9A441" stroke="#6B421C" strokeWidth="0.9" />
        <path d="M3 10.500C3 6.500 7 4.500 12 4.500s9 2 9 6c0 1-1 1.500-2 1.500H5c-1 0-2-.500-2-1.500z" fill="#7A4A1E" stroke="#4A2B0F" strokeWidth="0.9" />
        <path d="M12 4.500V.800" stroke="#4A2B0F" strokeWidth="2" strokeLinecap="round" />
        <path d="M6 8.500h12M8.500 6v5.500M12 5v6.500M15.500 6v5.500" stroke="#B98242" strokeWidth="0.7" />
      </g>
    )
  }
  return (
    <g transform={t}>
      <circle cx="12" cy="13" r="9.500" fill="#F2B632" stroke="#7A4E00" strokeWidth="0.9" />
      <path d="M2.600 11.500h18.800v3H2.600z" fill="#C4342B" stroke="#7A4E00" strokeWidth="0.700" />
      <path d="M12 16.500v5M9.800 18.200a2.200 2.200 0 1 1 4.400 0" stroke="#4A2F00" strokeWidth="1.500" fill="none" strokeLinecap="round" />
      <circle cx="12" cy="2.600" r="1.900" fill="none" stroke="#7A4E00" strokeWidth="1.200" />
    </g>
  )
}

const PIPS: Record<'7' | '8' | '9' | '10', [number, number][]> = {
  '7': [[56, 34], [82, 34], [56, 62], [82, 62], [56, 90], [82, 90], [69, 120]],
  '8': [[56, 30], [82, 30], [56, 60], [82, 60], [56, 90], [82, 90], [56, 120], [82, 120]],
  '9': [[56, 26], [82, 26], [56, 50], [82, 50], [56, 74], [82, 74], [56, 98], [82, 98], [69, 124]],
  '10': [[56, 24], [82, 24], [56, 49], [82, 49], [56, 74], [82, 74], [56, 99], [82, 99], [56, 124], [82, 124]],
}

/** Simple bust: König with crown and beard, Ober with feathered hat, Unter with cap. */
function Figure({ rank, suit }: { rank: 'U' | 'O' | 'K'; suit: Suit }) {
  const coat = INK[suit]
  return (
    <g strokeLinejoin="round">
      <path d="M38 150c0-26 12-38 30-38s30 12 30 38z" fill={coat} stroke="#2B1A0C" strokeWidth="1.500" />
      <path d="M58 113l10 15 10-15z" fill="#F7EBCB" stroke="#2B1A0C" strokeWidth="1.200" />
      <path d="M68 128v22" stroke="#F0C75E" strokeWidth="3" strokeDasharray="1 6" strokeLinecap="round" />
      <ellipse cx="68" cy="95" rx="14.500" ry="17" fill="#F3CFA6" stroke="#2B1A0C" strokeWidth="1.500" />
      <circle cx="62.500" cy="93" r="1.700" fill="#2B1A0C" />
      <circle cx="73.500" cy="93" r="1.700" fill="#2B1A0C" />
      {rank === 'K' ? (
        <path d="M54 98c1 16 8 21 14 21s13-5 14-21c-4 4-8 5-14 5s-10-1-14-5z" fill="#8A6A45" stroke="#2B1A0C" strokeWidth="1.200" />
      ) : (
        <path d="M61 102c3 3 11 3 14 0" stroke="#2B1A0C" strokeWidth="1.600" fill="none" strokeLinecap="round" />
      )}
      {rank === 'O' && <path d="M59 99c4-3 14-3 18 0" stroke="#5B3A1A" strokeWidth="2.600" fill="none" strokeLinecap="round" />}
      {rank === 'K' && (
        <g>
          <path d="M51 82V62l9 8 8-12 8 12 9-8v20z" fill="#F0C040" stroke="#2B1A0C" strokeWidth="1.500" />
          <circle cx="68" cy="75" r="2.600" fill="#C4342B" />
        </g>
      )}
      {rank === 'O' && (
        <g>
          <path d="M46 84c10-5 34-5 44 0l-4-5-6-14H56l-6 14z" fill={coat} stroke="#2B1A0C" strokeWidth="1.500" />
          <path d="M79 72c6-4 9-14 7-24-8 6-11 14-10 23z" fill="#FFF8E6" stroke="#2B1A0C" strokeWidth="1.200" />
        </g>
      )}
      {rank === 'U' && <path d="M52 86c0-14 7-20 16-20s16 6 16 20c-9-5-23-5-32 0z" fill={coat} stroke="#2B1A0C" strokeWidth="1.500" />}
    </g>
  )
}

function Artwork({ rank, suit }: { rank: Rank; suit: Suit }) {
  if (rank === 'A') {
    return (
      <g>
        <circle cx="66" cy="80" r="29" fill="none" stroke="#D8B45A" strokeWidth="2" strokeDasharray="4 3" />
        <SuitSign suit={suit} x={66} y={80} size={44} />
        <path d="M40 122h52l-5 7 5 7H40l5-7z" fill="#F0C75E" stroke="#8A6A1F" strokeWidth="1.200" />
        <text x="66" y="133" textAnchor="middle" fontSize="11" fontWeight="700" fill="#4A2F00">ASS</text>
      </g>
    )
  }
  if (rank === 'U' || rank === 'O' || rank === 'K') {
    return (
      <g>
        <Figure rank={rank} suit={suit} />
        {/* As on real Bavarian cards: the Ober carries his sign high, the Unter low. */}
        <SuitSign suit={suit} x={80} y={rank === 'U' ? 128 : 26} size={36} />
      </g>
    )
  }
  return <>{PIPS[rank].map(([x, y]) => <SuitSign key={`${x}-${y}`} suit={suit} x={x} y={y} size={21} />)}</>
}

/** One card face, or the back when `card` is null. Fills its box (2:3). */
export default function PlayingCard({ card, mini = false, className = '' }: { card: Card | null; mini?: boolean; className?: string }) {
  if (!card) {
    return (
      <svg viewBox="0 0 100 150" className={`block w-full h-full ${className}`} aria-hidden="true">
        <rect x="1" y="1" width="98" height="148" rx="10" fill="#FFFDF7" stroke="#2B1A0C" strokeOpacity="0.45" strokeWidth="2" />
        <rect x="8" y="8" width="84" height="134" rx="6" fill="#2E6B3A" />
        <path d="M8 41.500L41.500 8M8 75L75 8M8 108.500L92 24.500M8.500 141.500L92 58M42 142l50-50M75 142l17-17M58.500 8L92 41.500M25 8l67 67M8 24.500l84 84M8 58l84 84M8 91.500L58 142M8 125l17 17" stroke="#8FBF7F" strokeOpacity="0.550" strokeWidth="2" />
        <circle cx="50" cy="75" r="17" fill="#FFFDF7" stroke="#C9A045" strokeWidth="3" />
        <SuitSign suit="E" x={50} y={75} size={22} />
      </svg>
    )
  }
  const suit = suitOf(card)
  const rank = rankOf(card)
  return (
    <svg
      viewBox="0 0 100 150"
      className={`block w-full h-full ${className}`}
      role="img"
      aria-label={cardName(card)}
      style={{ fontFamily: 'var(--font-display)', fontVariantNumeric: 'lining-nums' }}
    >
      <title>{`${SUIT_NAMES[suit]} ${RANK_NAMES[rank]}`}</title>
      <rect x="1" y="1" width="98" height="148" rx="10" fill={PAPER[suit]} stroke={INK[suit]} strokeWidth="2.5" />
      {mini ? (
        <>
          <text x="50" y="66" textAnchor="middle" fontSize={rank === '10' ? 62 : 70} fontWeight="800" fill={INK[suit]}>{rank}</text>
          <SuitSign suit={suit} x={50} y={108} size={58} />
        </>
      ) : (
        <>
          <Artwork rank={rank} suit={suit} />
          <text x="21" y="36" textAnchor="middle" fontSize={rank === '10' ? 31 : 36} fontWeight="800" fill={INK[suit]} letterSpacing={rank === '10' ? -2 : 0}>{rank}</text>
          <SuitSign suit={suit} x={21} y={58} size={31} />
        </>
      )}
    </svg>
  )
}
