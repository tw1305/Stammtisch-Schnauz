/**
 * Where everything lies on the Schnauz Go table, seen from my chair: the others sit around the
 * far side of the table, the three open cards lie large in front of me, my hand is below.
 * All numbers in px of the part of the table above my hand.
 */

/** Places of the others, from my left around the table to my right: x (0 left edge, 1 right edge) and depth (0 far, 1 near). */
const PLACES: Record<number, [number, number][]> = {
  1: [[0.5, 0.3]],
  2: [[0.12, 0.5], [0.88, 0.5]],
  3: [[0, 0.9], [0.5, 0], [1, 0.9]],
  4: [[0, 1], [0.3, 0.08], [0.7, 0.08], [1, 1]],
  5: [[0, 1], [0.2, 0.2], [0.5, 0], [0.8, 0.2], [1, 1]],
  6: [[0, 1], [0.08, 0.36], [0.36, 0], [0.64, 0], [0.92, 0.36], [1, 1]],
  7: [[0, 1], [0.05, 0.37], [0.26, 0.04], [0.5, 0], [0.74, 0.04], [0.95, 0.37], [1, 1]],
}
/** Portrait size by number of others, for a phone (374 px). */
const AVATAR = [70, 70, 66, 64, 58, 54, 46, 42]
/** Height of a name plate; it covers the lower part of the portrait a little. */
const PLATE_H = 34
/** My portrait, in the line between table and hand. */
export const MY_AVATAR = 54
/** Height of that line. */
export const BAR_H = 58
const BAR_TOP = 6

export type SeatSpot = { x: number; y: number }
export type GoLayout = {
  /** Me first, then clockwise (= from my left around the table to my right). */
  seats: SeatSpot[]
  avatar: number
  plateW: number
  /** How far the name plates reach over the portraits. */
  overlap: number
  middle: { x: number; y: number; cardW: number }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** `n`: players including me. `ratio`: card height / width. */
export function layoutGo(W: number, H: number, n: number, ratio: number): GoLayout {
  const others = clamp(n - 1, 1, 7)
  const low = H < 330
  const overlap = low ? 18 : 8
  const scale = clamp(Math.min(W / 374, H / 420), 0.66, 1.4)
  const avatar = Math.round(AVATAR[others] * scale)
  const plateW = Math.round((others >= 6 ? 56 : others >= 2 ? 64 : 78) * clamp(scale, 0.95, 1.25))
  const half = Math.max(avatar, plateW) / 2
  const below = avatar / 2 + PLATE_H - overlap
  const token = avatar / 2 + below

  const top = (low ? 14 : 24) + avatar / 2 // room for the fan of cards and the sign with the last move
  // The players need so much height: one row, or a horseshoe of two or three.
  const rows = others >= 6 ? 2.6 : others >= 4 ? 1.85 : others === 3 ? 1.45 : 1
  const cardW = Math.max(40, Math.min(126, W * 0.285, (H - (top - avatar / 2) - rows * token - 22) / ratio))
  const cardH = cardW * ratio
  const bottom = low ? 8 : 14
  const free = H - bottom - cardH
  // On tall screens the cards don't stick to the lower edge.
  const lift = clamp((free - rows * token - 60) * 0.25, 0, 50)
  const y = H - bottom - cardH / 2 - lift
  const near = Math.max(top, free - lift - 8 - below)

  const seats = PLACES[others].map(([x, depth]) => ({ x: half + 3 + x * (W - 2 * half - 6), y: top + depth * (near - top) }))
  return {
    seats: [{ x: 6 + MY_AVATAR / 2 + 4, y: H + BAR_TOP + BAR_H / 2 }, ...seats],
    avatar, plateW, overlap,
    middle: { x: W / 2, y, cardW },
  }
}
