/**
 * Where everything lies on the Schnauz Go table: everybody sits around the table on the
 * stumps of the scene, me at the front, right above my cards. The three open cards are as
 * large as the players around them allow. All numbers in px of the table box.
 */
import { ACTIVE_SEATS } from '../table-scene.ts'

/** Stumps used per number of players (index into ACTIVE_SEATS), me first, then clockwise. */
const SEATS: Record<number, number[]> = {
  2: [5, 0],
  3: [5, 8, 2],
  4: [5, 8, 0, 2],
  5: [5, 7, 9, 1, 3],
  6: [5, 7, 8, 0, 2, 3],
  7: [5, 6, 8, 9, 1, 2, 4],
  8: [5, 6, 8, 9, 0, 1, 2, 4],
}
const BACK = [9, 0, 1]
/** Portrait size by number of players, for a phone (374 px). */
const AVATAR: Record<number, number> = { 2: 72, 3: 62, 4: 60, 5: 54, 6: 50, 7: 44, 8: 42 }
/** Height of a name plate; it covers the lower part of the portrait a little. */
const PLATE_H = 34
const FRONT = ACTIVE_SEATS[5].top / 100
const REAR = ACTIVE_SEATS[0].top / 100
/** My portrait on a phone, where it hangs over the edge into the line above my cards. */
export const MY_AVATAR = 50

export type SeatSpot = { x: number; y: number }
export type GoLayout = {
  img: { left: number; top: number; w: number; h: number }
  /** Me first, then clockwise (= from the left over the top to the right). */
  seats: SeatSpot[]
  avatar: number
  myAvatar: number
  plateW: number
  /** How far the name plates reach over the portraits. */
  overlap: number
  /** Height of the announcement at the top. */
  bannerH: number
  middle: { x: number; y: number; cardW: number }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** `n`: players including me. `ratio`: card height / width. */
export function layoutGo(W: number, H: number, n: number, ratio: number): GoLayout {
  const count = clamp(n, 2, 8)
  const low = H < 300
  const bannerH = low ? 46 : 62
  const overlap = low ? 18 : 8
  const scale = clamp(Math.min(W / 374, H / 340), 0.72, 1.5)
  const avatar = Math.round(Math.min(AVATAR[count] * scale, low ? 42 : 120))
  const plateW = Math.round((count >= 7 ? 56 : count >= 3 ? 62 : 76) * clamp(scale, 0.95, 1.3))
  const half = Math.max(avatar, plateW) / 2
  const tokenBelow = avatar / 2 + PLATE_H - overlap
  const highest = bannerH + (low ? 6 : 12) + avatar / 2

  // The scene: all stumps visible in width, my stump at the lower edge (on it, if there is room).
  const w = Math.max(W / 0.95, H / 1.5)
  const h = w * 1.5
  const spare = H - highest - (FRONT - REAR) * h
  const imgTop = clamp(H + 6 - clamp(spare, 0, MY_AVATAR * scale * 0.5 + 22) - FRONT * h, H - h, 0)
  const stump = (i: number) => ({ x: (W - w) / 2 + (ACTIVE_SEATS[i].left / 100) * w, y: imgTop + (ACTIVE_SEATS[i].top / 100) * h })

  const me = { x: W / 2, y: Math.min(H + 6, stump(5).y) }
  const onStump = me.y < H - MY_AVATAR / 2
  const myAvatar = onStump ? Math.round(MY_AVATAR * Math.min(scale, 1.4)) : MY_AVATAR
  const below = me.y - myAvatar / 2 - 14

  const ids = SEATS[count].slice(1)
  const seats = ids.map(i => {
    const s = stump(i)
    return BACK.includes(i) ? { x: s.x, y: Math.max(s.y, highest) } : { x: s.x < W / 2 ? half + 3 : W - half - 3, y: s.y }
  })
  // Players on the same side keep clear of each other and of both edges.
  const tokenH = avatar / 2 + tokenBelow + 5
  for (const side of [0, 1]) {
    const column = ids.map((_, k) => seats[k]).filter((s, k) => !BACK.includes(ids[k]) && (s.x > W / 2 ? 1 : 0) === side).sort((a, b) => a.y - b.y)
    let max = H - tokenBelow - 3
    for (const s of [...column].reverse()) {
      s.y = Math.min(s.y, max)
      max = s.y - tokenH
    }
    let min = highest
    for (const s of column) {
      s.y = Math.max(s.y, min)
      min = s.y + tokenH
    }
  }

  // Cards: between the players on the left and right, below those at the back.
  const back = seats.filter((_, k) => BACK.includes(ids[k]))
  const sides = seats.filter((_, k) => !BACK.includes(ids[k]))
  const room = sides.length > 0 ? W - 2 * (2 * half + 3) - 11 : W - 24
  const target = Math.min(w * 0.23, room / 3.16)
  const above = () => Math.max(bannerH + 14, ...back.map(s => s.y + tokenBelow + 5))
  const missing = Math.max(0, target * ratio - (below - above()))
  for (const s of back) s.y = Math.max(highest, s.y - missing)
  const cardW = Math.min(target, (below - above()) / ratio)
  const ch = cardW * ratio
  const y = clamp(imgTop + ((FRONT + REAR) / 2) * h, above() + ch / 2, below - ch / 2)

  // Back towards their stumps, as far as the cards allow.
  for (const [k, s] of seats.entries()) {
    if (BACK.includes(ids[k])) continue
    const beside = s.y + tokenBelow > y - ch / 2 && s.y - avatar / 2 < y + ch / 2
    const limit = beside ? W / 2 - (cardW * 3.16) / 2 - half - 5 : W / 2
    const x = clamp(Math.min(stump(ids[k]).x, W - stump(ids[k]).x), half + 3, Math.max(half + 3, limit))
    s.x = s.x < W / 2 ? x : W - x
  }

  return {
    img: { left: (W - w) / 2, top: imgTop, w, h },
    seats: [me, ...seats],
    avatar, myAvatar, plateW, overlap, bannerH,
    middle: { x: W / 2, y, cardW },
  }
}
