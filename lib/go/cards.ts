/** Schnauz Go: cards of the 32-card Bavarian deck and what three of them are worth. */

/** Eichel, Laub (G, from its other name Gras), Herz, Schellen */
export type Suit = 'E' | 'G' | 'H' | 'S'
/** 7–10, Unter, Ober, König, Ass */
export type Rank = '7' | '8' | '9' | '10' | 'U' | 'O' | 'K' | 'A'
export type Card = `${Suit}${Rank}`

export const SUITS: readonly Suit[] = ['E', 'G', 'H', 'S']
export const RANKS: readonly Rank[] = ['7', '8', '9', '10', 'U', 'O', 'K', 'A']
export const DECK: readonly Card[] = SUITS.flatMap(s => RANKS.map(r => `${s}${r}` as Card))

export const SUIT_NAMES: Record<Suit, string> = { E: 'Eichel', G: 'Laub', H: 'Herz', S: 'Schellen' }
export const RANK_NAMES: Record<Rank, string> = {
  '7': '7', '8': '8', '9': '9', '10': '10', U: 'Unter', O: 'Ober', K: 'König', A: 'Ass',
}

export const suitOf = (c: Card) => c[0] as Suit
export const rankOf = (c: Card) => c.slice(1) as Rank
export const cardName = (c: Card) => `${SUIT_NAMES[suitOf(c)]} ${RANK_NAMES[rankOf(c)]}`

export function cardValue(c: Card): number {
  const r = rankOf(c)
  if (r === 'A') return 11
  if (r === '7' || r === '8' || r === '9') return Number(r)
  return 10
}

export type ScoreKind = 'feuer' | 'schnauz' | 'drilling' | 'strasse' | 'farbe'
export type Score = { points: number; kind: ScoreKind }

/** Feuer has no point value of its own; it only has to rank above everything else. */
export const FEUER_POINTS = 32
export const SCHNAUZ_POINTS = 31
export const DRILLING_POINTS = 30.5
export const STRASSE_POINTS = 28.5

/** Value of a hand of three cards: the highest combination that applies. */
export function scoreHand(cards: readonly Card[]): Score {
  if (cards.length !== 3) throw new Error(`Eine Hand hat 3 Karten, nicht ${cards.length}`)
  const [a, b, c] = cards.map(rankOf)
  const same = a === b && b === c
  if (same && a === 'A') return { points: FEUER_POINTS, kind: 'feuer' }

  let best = 0
  for (const s of SUITS) {
    const sum = cards.filter(x => suitOf(x) === s).reduce((n, x) => n + cardValue(x), 0)
    if (sum > best) best = sum
  }
  if (best === SCHNAUZ_POINTS) return { points: SCHNAUZ_POINTS, kind: 'schnauz' }
  if (same) return { points: DRILLING_POINTS, kind: 'drilling' }
  const oneSuit = cards.every(x => suitOf(x) === suitOf(cards[0]))
  if (oneSuit && (['7', '8', '9'] as Rank[]).every(r => cards.some(x => rankOf(x) === r))) {
    return { points: STRASSE_POINTS, kind: 'strasse' }
  }
  return { points: best, kind: 'farbe' }
}

/** "24", "30,5", "Schnauz", "Feuer" */
export function scoreLabel(s: Score): string {
  if (s.kind === 'feuer') return 'Feuer'
  if (s.kind === 'schnauz') return 'Schnauz'
  return String(s.points).replace('.', ',')
}
