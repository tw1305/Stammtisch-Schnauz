/**
 * Draws the wooden table top of Schnauz Go (public/table-top.webp). Run: node scripts/draw-table.mjs
 * Planks across the picture with grain, knots and dark joints, in the colours of the winter scene.
 */
import sharp from 'sharp'

const W = 900
const H = 1500
const PLANK = 150
let seed = 7
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const between = (a, b) => a + rnd() * (b - a)

const planks = Array.from({ length: Math.ceil(H / PLANK) }, (_, i) => {
  const y = i * PLANK
  const tone = between(-7, 7)
  const base = `rgb(${122 + tone},${74 + tone * 0.8},${38 + tone * 0.6})`
  const joint = between(150, W - 150)
  const lines = Array.from({ length: 13 }, () => {
    const ly = y + between(8, PLANK - 8)
    const a = between(-7, 7)
    const b = between(-7, 7)
    return `<path d="M0 ${ly}C${W * 0.3} ${ly + a} ${W * 0.65} ${ly + b} ${W} ${ly + between(-4, 4)}" stroke="#3B1F0C" stroke-opacity="${between(0.1, 0.34).toFixed(2)}" stroke-width="${between(0.8, 2.4).toFixed(1)}" fill="none"/>`
  }).join('')
  const knot = rnd() < 0.55 ? (() => {
    const kx = between(80, W - 80)
    const ky = y + between(45, PLANK - 45)
    return [30, 21, 13, 6].map((q, k) => `<ellipse cx="${kx}" cy="${ky}" rx="${q * 1.9}" ry="${q * 0.72}" fill="${k === 3 ? '#3B1F0C' : 'none'}" fill-opacity="0.6" stroke="#3B1F0C" stroke-opacity="${0.22 + k * 0.08}" stroke-width="2"/>`).join('')
  })() : ''
  return `<g>
    <rect x="0" y="${y}" width="${W}" height="${PLANK}" fill="${base}"/>
    ${lines}${knot}
    <rect x="0" y="${y}" width="${W}" height="${PLANK}" fill="url(#bevel)"/>
    <path d="M${joint} ${y}v${PLANK}" stroke="#1E0F05" stroke-opacity="0.75" stroke-width="4"/>
    <path d="M${joint + 3.500} ${y}v${PLANK}" stroke="#E2A765" stroke-opacity="0.22" stroke-width="2"/>
    <rect x="0" y="${y - 2.500}" width="${W}" height="5" fill="#1E0F05" fill-opacity="0.85"/>
    <rect x="0" y="${y + 2.500}" width="${W}" height="2.500" fill="#F0BC7E" fill-opacity="0.28"/>
  </g>`
}).join('')

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs>
    <linearGradient id="bevel" x1="0" x2="0" y1="0" y2="1">
      <stop offset="0" stop-color="#FFD9A0" stop-opacity="0.16"/><stop offset="0.2" stop-color="#FFD9A0" stop-opacity="0.03"/>
      <stop offset="0.8" stop-color="#1E0F05" stop-opacity="0.03"/><stop offset="1" stop-color="#1E0F05" stop-opacity="0.26"/>
    </linearGradient>
    <filter id="grain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.0035 0.11" numOctaves="4" seed="11"/>
      <feColorMatrix values="0 0 0 0 0.13  0 0 0 0 0.06  0 0 0 0 0.02  1.500 0 0 0 -0.480"/>
    </filter>
    <filter id="shine" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.0025 0.06" numOctaves="3" seed="29"/>
      <feColorMatrix values="0 0 0 0 1  0 0 0 0 0.76  0 0 0 0 0.44  0 1.300 0 0 -0.560"/>
    </filter>
  </defs>
  ${planks}
  <rect width="${W}" height="${H}" filter="url(#grain)" opacity="0.75"/>
  <rect width="${W}" height="${H}" filter="url(#shine)" opacity="0.5"/>
</svg>`

const { size } = await sharp(Buffer.from(svg)).webp({ quality: 78 }).toFile('public/table-top.webp')
console.log(`public/table-top.webp ${Math.round(size / 1024)} KB`)
