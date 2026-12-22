/**
 * Where everything lies on the Schnauz Go table: the other players in an arc along the
 * top, the three open cards below them over the full width, and me at the lower edge,
 * next to my own cards. All numbers in px of the table box.
 */

/** Middle of the wooden table in the scene image (share of its height, see lib/table-scene). */
const TABLE_Y = 0.608
/** Portrait size by number of other players, for a phone (374 px). */
const AVATAR = [72, 72, 68, 62, 56, 48, 44, 40]
/** Height of a name plate; it covers the lower part of the portrait a little. */
const PLATE_H = 34
const MAX_CARD = 132
/** My portrait; it hangs over the lower edge into the line above my cards. */
export const MY_AVATAR = 50

export type SeatSpot = { x: number; y: number }
export type GoLayout = {
  img: { left: number; top: number; w: number; h: number }
  /** Me first, then clockwise (= from the left over the top to the right). */
  seats: SeatSpot[]
  avatar: number
  plateW: number
  /** How far the name plates reach over the portraits. */
  overlap: number
  /** Name plates to the right of the portraits instead of below them (low screens). */
  beside: boolean
  /** Height of the announcement at the top. */
  bannerH: number
  middle: { x: number; y: number; cardW: number }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const spread = (n: number, from: number, to: number) => Array.from({ length: n }, (_, i) => (n === 1 ? (from + to) / 2 : from + ((to - from) * i) / (n - 1)))

/** `n`: players including me. `ratio`: card height / width. */
export function layoutGo(W: number, H: number, n: number, ratio: number): GoLayout {
  const others = clamp(n - 1, 1, 7)
  // On low screens everything but the cards gives way.
  const low = H < 300
  const bannerH = low ? 46 : 62
  const overlap = low && others > 3 ? 18 : 8
  const top = bannerH + (low ? 10 : 14)
  const beside = low && others <= 3
  const scale = clamp(Math.min(W / 374, H / 350), 0.72, 1.4)
  const slot = Math.min((W - 6) / others, 110 * scale)
  const plateW = beside ? 74 : Math.round(Math.min(slot - 3, 82 * clamp(scale, 0.95, 1.25)))
  const avatar = beside ? 36 : Math.round(Math.min(slot - 10, AVATAR[others] * scale))

  const edge = (beside ? avatar + plateW - overlap : plateW) / 2 + 4
  const y0 = top + avatar / 2 + (low ? 4 : 10)
  const xs = others === 2 ? [W * 0.27, W * 0.73] : spread(others, edge, W - edge)
  // A slight arc around the table.
  const arc = others > 2 && !low ? 12 * scale : 0
  let spots: SeatSpot[] = xs.map(x => ({ x, y: y0 + arc * (Math.abs(x - W / 2) / (W / 2)) ** 2 }))
  const above = () => Math.max(...spots.map(s => s.y)) + avatar / 2 + (beside ? 0 : PLATE_H - overlap) + 6
  const lowest = H - 18 // the name plates of the cards hang over a little

  const cardW = Math.max(34, Math.min(MAX_CARD, (W - 20) / 3.16, (lowest - above()) / ratio))
  // Room to spare on tall screens: everybody moves towards the middle.
  const spare = Math.max(0, lowest - above() - cardW * ratio)
  spots = spots.map(s => ({ x: s.x, y: s.y + spare * 0.4 }))
  const y = (above() + lowest) / 2

  const w = Math.max(W * 1.3, H / 1.5)
  const h = w * 1.5
  return {
    img: { left: (W - w) / 2, top: clamp(y - TABLE_Y * h, H - h, 0), w, h },
    seats: [{ x: 14 + MY_AVATAR / 2 + 6, y: H + MY_AVATAR / 2 + 6 }, ...spots],
    avatar, plateW, overlap, beside, bannerH,
    middle: { x: W / 2, y, cardW },
  }
}
