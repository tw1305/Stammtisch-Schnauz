/**
 * The illustrated table scene of the current season: image, measured seats and the
 * layout that fits both into any box. Shared by the round at the real table
 * (GameTable) and Schnauz Go (GoTable). New image → measure again here only.
 */

/** Scene shown while a round is played (Season 4: snowy clearing at Christmas).
 *  The autumn picture from before is still in public/table-season4.webp; its stumps sit about 1 % lower. */
export const ACTIVE_BG = '/table-season4-winter.webp'
/** Snow falls in this scene; to be switched off together with the winter picture. */
export const SNOWING = true

// Exact seat centers (% of the image) measured off the 10 tree-stump tops in
// table-season4-winter.webp (1024×1536, native 2:3). Ordered clockwise starting at the
// back-centre stump. For fewer players we sample this list evenly by index so the
// used seats stay spread around the table instead of clustering on one side.
export const ACTIVE_SEATS: { left: number; top: number }[] = [
  { left: 50.5, top: 40.8 }, // back, top-center
  { left: 71.5, top: 43.9 }, // back-right
  { left: 85.9, top: 51.2 }, // right
  { left: 87.4, top: 63.8 }, // right, lower
  { left: 73.8, top: 74.2 }, // front-right
  { left: 49.1, top: 79.2 }, // front, bottom-center
  { left: 26.2, top: 73.6 }, // front-left
  { left: 12.7, top: 63.5 }, // left, lower
  { left: 14.4, top: 51.2 }, // left
  { left: 29.1, top: 43.9 }, // back-left
]

// Fallback for the rare session with more players than drawn seats (11+): grows an
// ellipse (fitted to the same 10 seats) outward into the surrounding clearing,
// clamped so nobody drifts into the treeline or off the image.
export const ACTIVE_TABLE = { cx: 49.8, cy: 60.0, rx: 37.1, ry: 19.2 }
export const ACTIVE_BOUNDS = { left: [4, 96] as [number, number], top: [40, 86] as [number, number] }

export function activeScaleFor(count: number): number {
  if (count <= ACTIVE_SEATS.length) return 1
  return Math.min(1 + (count - ACTIVE_SEATS.length) * 0.12, 1.3)
}

export type ActiveSizing = { avatar: number; name: string; bal: string; minW: number; maxW: number }

export function activeSizingFor(count: number): ActiveSizing {
  if (count <= 2) return { avatar: 100, name: 'text-sm', bal: 'text-sm', minW: 58, maxW: 104 }
  if (count === 3) return { avatar: 88, name: 'text-sm', bal: 'text-xs', minW: 54, maxW: 96 }
  if (count === 4) return { avatar: 72, name: 'text-xs', bal: 'text-xs', minW: 48, maxW: 84 }
  if (count === 5) return { avatar: 62, name: 'text-xs', bal: 'text-[11px]', minW: 44, maxW: 76 }
  if (count === 6) return { avatar: 52, name: 'text-[11px]', bal: 'text-[11px]', minW: 40, maxW: 68 }
  if (count === 7) return { avatar: 46, name: 'text-[11px]', bal: 'text-[10px]', minW: 38, maxW: 62 }
  if (count === 8) return { avatar: 42, name: 'text-[10px]', bal: 'text-[10px]', minW: 36, maxW: 58 }
  if (count === 9) return { avatar: 40, name: 'text-[10px]', bal: 'text-[9px]', minW: 34, maxW: 56 }
  if (count === 10) return { avatar: 38, name: 'text-[9px]', bal: 'text-[9px]', minW: 32, maxW: 52 }
  return { avatar: 34, name: 'text-[9px]', bal: 'text-[8px]', minW: 30, maxW: 48 }
}

/** Reference table width the active sizings above were designed for (phone width). */
export const REF_WIDTH = 343
/** Part of the scene image that must stay visible (the rest may be cropped). */
const VIS_X = 0.95 // crop at most 2.5 % per side, so the outer stumps keep room for their tokens
const VIS_Y = 0.6 // keeps the band around the stumps (≈ 31–91 % of the height)
const SEAT_CENTER_Y = 0.6 // vertical centre of the stump ring in the image
const PLATE_H = 36 // name plate height (px at scale 1) below the avatar

export type ActiveLayout = {
  img: { left: number; top: number; w: number; h: number }
  seats: { left: number; top: number }[] // % of the box
  scale: number // token scale relative to the phone-sized design
}

/**
 * Fits the 2:3 scene into a box of any shape: as large as possible while the
 * stump ring stays visible, centred on the stumps. Tokens scale with the image;
 * the vertical fit caps that scale, and a token at the very left/right edge is
 * nudged inward a little rather than shrinking every token.
 */
export function layoutActive(
  W: number,
  H: number,
  rawSeats: { left: number; top: number }[],
  avatar0: number,
  plate0: number
): ActiveLayout {
  const w = Math.min(W / VIS_X, H / (1.5 * VIS_Y))
  const h = w * 1.5
  const left = (W - w) / 2
  let top = H / 2 - SEAT_CENTER_Y * h
  if (h >= H) top = Math.min(0, Math.max(H - h, top))
  else top = (H - h) / 2
  const px = rawSeats.map(r => ({ x: left + (r.left / 100) * w, y: top + (r.top / 100) * h }))

  let scale = Math.min(1.9, w / REF_WIDTH)
  for (const { y } of px) {
    scale = Math.min(
      scale,
      (y - 2) / (avatar0 / 2), // top edge (avatar)
      (H - y - 2) / (avatar0 / 2 + PLATE_H) // bottom edge (avatar + name plate)
    )
  }
  scale = Math.max(0.6, scale)
  const halfW = (Math.max(avatar0, plate0) / 2) * scale
  const clampX = (x: number) => Math.min(W - halfW - 2, Math.max(halfW + 2, x))
  return {
    img: { left, top, w, h },
    seats: px.map(({ x, y }) => ({ left: (clampX(x) / W) * 100, top: (y / H) * 100 })),
    scale,
  }
}
