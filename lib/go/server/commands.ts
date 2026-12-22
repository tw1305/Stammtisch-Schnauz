/** Schnauz Go server: checks what a browser has sent before anything else looks at it. */
import type { ChatMessage, GoCommand } from '../api.ts'
import { EMOJIS, MAX_STAKE, MESSAGE_MAX, SEATS } from '../config.ts'
import type { GoAction } from '../engine.ts'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function parseAction(v: unknown): GoAction | null {
  if (!isObject(v)) return null
  switch (v.type) {
    case 'look':
      return isInt(v.packet, 0, 1) ? { type: 'look', packet: v.packet as 0 | 1 } : null
    case 'swapOne':
      return isInt(v.handIndex, 0, 2) && isInt(v.middleIndex, 0, 2) ? { type: 'swapOne', handIndex: v.handIndex, middleIndex: v.middleIndex } : null
    case 'keep': case 'lay': case 'swapAll': case 'shove': case 'knock': case 'stay':
      return { type: v.type }
    default:
      return null
  }
}

/** A clean copy with only the known fields, or null. */
export function parseCommand(v: unknown): GoCommand | null {
  if (!isObject(v) || !isUuid(v.id)) return null
  const { id } = v
  switch (v.cmd) {
    case 'open': case 'stake':
      return isInt(v.stake, 1, MAX_STAKE) ? { id, cmd: v.cmd, stake: v.stake } : null
    case 'sit':
      return isInt(v.seat, 0, SEATS - 1) ? { id, cmd: 'sit', seat: v.seat } : null
    case 'pause':
      return typeof v.on === 'boolean' ? { id, cmd: 'pause', on: v.on } : null
    case 'removeBot':
      return isUuid(v.playerId) ? { id, cmd: 'removeBot', playerId: v.playerId } : null
    case 'level':
      return v.level === 'einfach' || v.level === 'normal' ? { id, cmd: 'level', level: v.level } : null
    case 'act': {
      const action = parseAction(v.action)
      return action && isUuid(v.roundId) && isInt(v.seq, 0, 1_000_000) ? { id, cmd: 'act', roundId: v.roundId, seq: v.seq, action } : null
    }
    case 'leave': case 'addBot': case 'start': case 'ready': case 'back': case 'close':
      return { id, cmd: v.cmd }
    default:
      return null
  }
}

/** A chat text without control characters, or one of our emojis; null if it is neither. */
export function parseMessage(v: Record<string, unknown>): Pick<ChatMessage, 'kind' | 'body'> | null {
  if (typeof v.body !== 'string') return null
  if (v.kind === 'emoji') return (EMOJIS as readonly string[]).includes(v.body) ? { kind: 'emoji', body: v.body } : null
  if (v.kind !== 'text') return null
  const body = v.body.replace(/[\p{Cc}\u202A-\u202E\u2066-\u2069]+/gu, ' ').trim()
  return body && [...body].length <= MESSAGE_MAX ? { kind: 'text', body } : null
}
