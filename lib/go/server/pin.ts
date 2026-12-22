/** Schnauz Go server: hashing of PINs and device tokens. Neither is ever stored in the clear. */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const derive = (pin: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) => scrypt(pin, salt, 32, (e, key) => (e ? reject(e) : resolve(key))))

export const isPin = (v: unknown): v is string => typeof v === 'string' && /^\d{4}$/.test(v)

export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16)
  return `${salt.toString('hex')}:${(await derive(pin, salt)).toString('hex')}`
}

export async function checkPin(pin: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(':').map(h => Buffer.from(h, 'hex'))
  return timingSafeEqual(await derive(pin, salt), key)
}

const sha256 = (v: string) => createHash('sha256').update(v).digest()
export const newToken = () => randomBytes(32).toString('base64url')
export const hashToken = (token: string) => sha256(token).toString('hex')
/** Compares secrets of any length without revealing where they differ. */
export const sameSecret = (a: string, b: string) => timingSafeEqual(sha256(a), sha256(b))
