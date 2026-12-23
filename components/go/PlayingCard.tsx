import { DECK, cardName, type Card } from '@/lib/go/cards'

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

/** One card of our deck, or the back when `card` is null. Fills its box (see CARD_RATIO). */
export default function PlayingCard({ card }: { card: Card | null }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src(card)} alt={card ? cardName(card) : ''} draggable={false} decoding="sync" className="block w-full h-full select-none" />
  )
}
