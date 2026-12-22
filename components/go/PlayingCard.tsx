import { DECK, RANK_NAMES, SUIT_NAMES, cardName, rankOf, suitOf, type Card, type Suit } from '@/lib/go/cards'

/** Height of a card relative to its width (the scans in public/cards, 420×724). */
export const CARD_RATIO = 724 / 420
/** Matches the rounded corners of the scans; for shadows and outlines around a card. */
export const CARD_RADIUS = '10.5% / 6.1%'

const src = (card: Card | null) => `/cards/${card ?? 'back'}.webp`

let preloaded: HTMLImageElement[] | null = null
/** Loads the whole deck once, so no card appears late when it is dealt. */
export function preloadCards() {
  preloaded ??= [null, ...DECK].map(c => {
    const img = new Image()
    img.src = src(c)
    return img
  })
}

const INK: Record<Suit, string> = { E: '#5A3413', G: '#176022', H: '#B3122F', S: '#8A4B00' }
/** Ground of the tiny cards, so the suit is clear at a glance. */
const PAPER: Record<Suit, string> = { E: '#F1E4CF', G: '#DFF1D8', H: '#FCE1E4', S: '#FFF1B8' }

/** Suit signs in the colours of our deck, drawn in a 24×24 box. */
function SuitSign({ suit }: { suit: Suit }) {
  if (suit === 'H') {
    return (
      <g>
        <path d="M12 22C5 16 1.500 12.500 1.500 8 1.500 4.700 4 2.500 6.800 2.500c2.300 0 4.200 1.300 5.200 3.400 1-2.100 2.900-3.400 5.200-3.400 2.800 0 5.300 2.200 5.300 5.500 0 4.500-3.500 8-10.500 14z" fill="#E8174B" />
        <path d="M12 22V5.900c1-2.100 2.900-3.400 5.200-3.400 2.800 0 5.300 2.200 5.300 5.500 0 4.500-3.500 8-10.500 14z" fill="#96103A" />
      </g>
    )
  }
  if (suit === 'G') {
    return (
      <g>
        <path d="M12 1C14.500 6 22 8.500 22 14.500c0 3-2.300 5-5 5-2 0-4-.900-5-2.700-1 1.800-3 2.700-5 2.700-2.700 0-5-2-5-5C2 8.500 9.500 6 12 1z" fill="#1FBF3C" stroke="#0B4A18" strokeWidth="0.8" />
        <path d="M12 1C14.500 6 22 8.500 22 14.500c0 3-2.300 5-5 5-2 0-4-.900-5-2.700z" fill="#0E7A28" />
        <path d="M12 16v7" stroke="#0B4A18" strokeWidth="1.800" strokeLinecap="round" />
      </g>
    )
  }
  if (suit === 'E') {
    return (
      <g stroke="#2B1A0C" strokeWidth="0.700" strokeLinejoin="round">
        <path d="M7 12V5l5-4.500V12z" fill="#FFE11A" />
        <path d="M12 12V.500L17 5v7z" fill="#B3182B" />
        <path d="M7 11h10v2.500H7z" fill="#35B6E0" />
        <path d="M4.500 16.500c0-2.300 3-3.800 7.500-3.800s7.500 1.500 7.500 3.800c0 2.700-3.500 4.700-7.500 4.700s-7.500-2-7.500-4.700z" fill="#158A35" />
        <path d="M12 21.200V24" stroke="#0B4A18" strokeWidth="1.800" strokeLinecap="round" />
      </g>
    )
  }
  return (
    <g stroke="#2B1A0C" strokeWidth="0.700">
      <path d="M2 12a10 10 0 0 1 20 0z" fill="#FFDE1F" />
      <path d="M12 2a10 10 0 0 1 10 10H12z" fill="#C67A1B" />
      <path d="M2 12a10 10 0 0 0 20 0z" fill="#158A35" />
      <path d="M2.200 9.500h19.600v5H2.200z" fill="#D3164A" />
      <g fill="#2B1A0C" stroke="none"><circle cx="6.500" cy="12" r="1.400" /><circle cx="12" cy="12" r="1.400" /><circle cx="17.500" cy="12" r="1.400" /></g>
    </g>
  )
}

/** One suit sign on its own, e.g. next to a card's name. */
export function SuitIcon({ suit, size = 14 }: { suit: Suit; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={SUIT_NAMES[suit]} className="inline-block shrink-0">
      <SuitSign suit={suit} />
    </svg>
  )
}

/** Readable name plate on the lower edge of a card; the drawing itself stays as it is. */
export function CardTag({ card, width }: { card: Card; width: number | string }) {
  const suit = suitOf(card)
  const rank = rankOf(card)
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute left-1/2 bottom-0 z-10 flex -translate-x-1/2 translate-y-[45%] items-center justify-center rounded-full border-2 bg-white font-extrabold leading-none shadow-md"
      style={{ borderColor: INK[suit], color: INK[suit], gap: `calc(${typeof width === 'number' ? `${width}px` : width} * 0.05)`, fontSize: `calc(${typeof width === 'number' ? `${width}px` : width} * 0.2)`, padding: '0.16em 0.5em' }}
    >
      <svg viewBox="0 0 24 24" style={{ width: '1.05em', height: '1.05em' }}><SuitSign suit={suit} /></svg>
      {rank}
    </span>
  )
}

/** One card of our deck, or the back when `card` is null. Fills its box (see CARD_RATIO). */
export default function PlayingCard({ card, mini = false }: { card: Card | null; mini?: boolean }) {
  if (card && mini) {
    const suit = suitOf(card)
    const rank = rankOf(card)
    return (
      <svg viewBox="0 0 100 150" className="block w-full h-full" role="img" aria-label={cardName(card)} style={{ fontFamily: 'var(--font-display)', fontVariantNumeric: 'lining-nums' }}>
        <title>{`${SUIT_NAMES[suit]} ${RANK_NAMES[rank]}`}</title>
        <rect x="2" y="2" width="96" height="146" rx="12" fill={PAPER[suit]} stroke={INK[suit]} strokeWidth="4" />
        <text x="50" y="66" textAnchor="middle" fontSize={rank === '10' ? 62 : 70} fontWeight="800" fill={INK[suit]}>{rank}</text>
        <g transform="translate(21 79) scale(2.4)"><SuitSign suit={suit} /></g>
      </svg>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src(card)} alt={card ? cardName(card) : ''} draggable={false} decoding="sync" className="block w-full h-full select-none" />
  )
}
