/**
 * Cuts the scanned Bavarian deck (karten-scans/*.png, not in Git) into single cards:
 * public/cards/<suit><rank>.webp and back.webp. Run: node scripts/cut-cards.mjs
 *
 * Expected: one sheet per suit, cards lying on their side on a black ground, two
 * columns (Ass, König, Ober, Unter | 10, 9, 8, 7), and one sheet with the back.
 */
import sharp from 'sharp'

const SHEETS = { Eichel: 'E', Laub: 'G', Herz: 'H', Schell: 'S' }
const ORDER = ['A', 'K', 'O', 'U', '10', '9', '8', '7']
const OUT_W = 420
const OUT_H = 724
const STEP = 4 // cards are found on a copy this much smaller

/** Least squares x = a + b·t, after dropping outliers twice. */
function fit(points) {
  let p = points
  let a = 0
  let b = 0
  for (let k = 0; k < 3; k++) {
    const n = p.length
    const mt = p.reduce((s, q) => s + q[0], 0) / n
    const mv = p.reduce((s, q) => s + q[1], 0) / n
    b = p.reduce((s, q) => s + (q[0] - mt) * (q[1] - mv), 0) / p.reduce((s, q) => s + (q[0] - mt) ** 2, 0)
    a = mv - b * mt
    const err = p.map(q => Math.abs(q[1] - a - b * q[0]))
    const limit = Math.max(1, [...err].sort((x, y) => x - y)[Math.floor(n * 0.8)])
    p = p.filter((_, i) => err[i] <= limit)
  }
  return { a, b }
}

async function findCards(file) {
  const { data, info } = await sharp(file, { limitInputPixels: false }).greyscale().toBuffer({ resolveWithObject: true })
    .then(r => sharp(r.data, { limitInputPixels: false }).resize({ width: Math.round(r.info.width / STEP) }).raw().toBuffer({ resolveWithObject: true }))
  const { width: W, height: H, channels: C } = info
  const seen = new Uint8Array(W * H)
  const bright = i => data[i * C] > 150
  const cards = []
  for (let s = 0; s < W * H; s++) {
    if (seen[s] || !bright(s)) continue
    const stack = [s]
    seen[s] = 1
    const px = []
    while (stack.length) {
      const i = stack.pop()
      px.push(i)
      const x = i % W
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
        if (j >= 0 && j < W * H && !seen[j] && bright(j)) { seen[j] = 1; stack.push(j) }
      }
    }
    let x0 = W, x1 = 0, y0 = H, y1 = 0
    const L = new Map(), R = new Map(), T = new Map(), B = new Map()
    for (const i of px) {
      const x = i % W, y = (i - x) / W
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
      if (!(L.get(y) <= x)) L.set(y, x)
      if (!(R.get(y) >= x)) R.set(y, x)
      if (!(T.get(x) <= y)) T.set(x, y)
      if (!(B.get(x) >= y)) B.set(x, y)
    }
    const w = x1 - x0, h = y1 - y0
    if (w < W * 0.4 || w > W * 0.55 || h < H * 0.15 || h > H * 0.25) continue // no card
    const mid = (m, lo, hi) => [...m].filter(([t]) => t > lo + (hi - lo) * 0.2 && t < hi - (hi - lo) * 0.2)
    cards.push({
      box: { x0, x1, y0, y1 },
      left: fit(mid(L, y0, y1)), right: fit(mid(R, y0, y1)), top: fit(mid(T, x0, x1)), bottom: fit(mid(B, x0, x1)),
      cut: { left: x0 <= 1, top: y0 <= 1 },
    })
  }
  return cards
}

/** Corner of a near-vertical line x = a + b·y and a near-horizontal line y = c + d·x. */
const cross = (v, h) => {
  const y = (h.a + h.b * v.a) / (1 - h.b * v.b)
  return [v.a + v.b * y, y]
}

async function cut(sheet, card, name, size) {
  // A card that reaches over the edge of the scan: place the missing side by the size of the others.
  if (card.cut.left) card.left = { a: card.right.a - size.w, b: card.right.b }
  if (card.cut.top) card.top = { a: card.bottom.a - size.h, b: card.bottom.b }
  // Turned upright (90° clockwise): the scan's left side becomes the top.
  const scale = STEP
  const [tl, bl, tr, br] = [cross(card.left, card.top), cross(card.left, card.bottom), cross(card.right, card.top), cross(card.right, card.bottom)]
    .map(([x, y]) => [(x + 0.5) * scale, (y + 0.5) * scale])
  const { data, info } = sheet
  const { width: W, height: H, channels: C } = info
  const w = OUT_W * 3, h = OUT_H * 3
  const out = Buffer.alloc(w * h * 3, 255)
  const inset = 0.006 // leaves the worn edge out
  for (let y = 0; y < h; y++) {
    const u = inset + (y / (h - 1)) * (1 - 2 * inset) // along the scan's x
    for (let x = 0; x < w; x++) {
      const v = 1 - (inset + (x / (w - 1)) * (1 - 2 * inset)) // along the scan's y, from the bottom
      const sx = (tl[0] * (1 - u) + tr[0] * u) * (1 - v) + (bl[0] * (1 - u) + br[0] * u) * v
      const sy = (tl[1] * (1 - u) + tr[1] * u) * (1 - v) + (bl[1] * (1 - u) + br[1] * u) * v
      const ix = Math.floor(sx), iy = Math.floor(sy)
      if (ix < 0 || iy < 0 || ix >= W - 1 || iy >= H - 1) continue
      const fx = sx - ix, fy = sy - iy, i = (iy * W + ix) * C, o = (y * w + x) * 3
      for (let c = 0; c < 3; c++) {
        out[o + c] = (data[i + c] * (1 - fx) + data[i + C + c] * fx) * (1 - fy) + (data[i + W * C + c] * (1 - fx) + data[i + W * C + C + c] * fx) * fy
      }
    }
  }
  const r = OUT_W * 0.105
  const mask = Buffer.from(`<svg width="${OUT_W}" height="${OUT_H}"><rect width="${OUT_W}" height="${OUT_H}" rx="${r}" fill="#fff"/></svg>`)
  const small = await sharp(out, { raw: { width: w, height: h, channels: 3 } }).resize(OUT_W, OUT_H, { kernel: 'lanczos3' }).png().toBuffer()
  const { size: bytes } = await sharp(small).ensureAlpha().composite([{ input: mask, blend: 'dest-in' }]).webp({ quality: 80, alphaQuality: 90 }).toFile(`public/cards/${name}.webp`)
  console.log(name, `${Math.round(bytes / 1024)} KB`, card.cut.left ? 'links ergänzt' : '', card.cut.top ? 'oben ergänzt' : '')
}

const width = c => cross(c.right, c.top)[0] - cross(c.left, c.top)[0]
const height = c => cross(c.left, c.bottom)[1] - cross(c.left, c.top)[1]
const pixels = file => sharp(file, { limitInputPixels: false }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
const median = a => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]

const sheets = await Promise.all(Object.entries(SHEETS).map(async ([sheet, suit]) => {
  const file = `karten-scans/${sheet}.png`
  const cards = await findCards(file)
  if (cards.length !== 8) throw new Error(`${sheet}: ${cards.length} statt 8 Karten gefunden`)
  const middle = (Math.min(...cards.map(c => c.box.x0)) + Math.max(...cards.map(c => c.box.x1))) / 2
  const column = c => ((c.box.x0 + c.box.x1) / 2 < middle ? 0 : 1)
  cards.sort((a, b) => column(a) - column(b) || a.box.y0 - b.box.y0)
  return { file, suit, cards }
}))
const whole = sheets.flatMap(s => s.cards).filter(c => !c.cut.left && !c.cut.top)
const size = { w: median(whole.map(width)), h: median(whole.map(height)) }
console.log('Kartengröße', size, 'Verhältnis', (size.w / size.h).toFixed(3))
for (const { file, suit, cards } of sheets) {
  const sheet = await pixels(file)
  await Promise.all(cards.map((c, i) => cut(sheet, c, suit + ORDER[i], size)))
}
const [back] = await findCards('karten-scans/Rückseite.png')
await cut(await pixels('karten-scans/Rückseite.png'), back, 'back', size)
