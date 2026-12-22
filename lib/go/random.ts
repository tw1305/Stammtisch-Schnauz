/** Schnauz Go: random numbers come from outside the engine, so tests can fix them. */

/** Uniform integer in [0, n). */
export type RandomInt = (n: number) => number

/** Cryptographic randomness without modulo bias (values above the last full multiple are redrawn). */
export const cryptoRandomInt: RandomInt = n => {
  const limit = Math.floor(0x1_0000_0000 / n) * n
  const buf = new Uint32Array(1)
  do crypto.getRandomValues(buf)
  while (buf[0] >= limit)
  return buf[0] % n
}

/** Repeatable randomness for tests (mulberry32). */
export function seededRandomInt(seed: number): RandomInt {
  let a = seed >>> 0
  return n => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 0x1_0000_0000) * n)
  }
}

/** Fisher–Yates; returns a new array. */
export function shuffle<T>(items: readonly T[], random: RandomInt): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = random(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
