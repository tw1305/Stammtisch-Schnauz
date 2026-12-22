/** Schnauz Go: what browser and server send each other (app/api/go). No secrets, no foreign cards. */
import type { BotLevel } from './bots.ts'
import type { GoAction, GoError } from './engine.ts'
import type { RoundRecord } from './record.ts'
import type { RoundView } from './view.ts'

/** Every command carries an id, so one sent twice only counts once. */
export type GoCommand = { id: string } & (
  | { cmd: 'open'; stake: number }
  | { cmd: 'sit'; seat: number }
  | { cmd: 'leave' }
  | { cmd: 'stake'; stake: number }
  | { cmd: 'addBot' }
  | { cmd: 'removeBot'; playerId: string }
  | { cmd: 'level'; level: BotLevel }
  | { cmd: 'start' }
  /** `roundId` and `seq` say which situation the player saw when deciding. */
  | { cmd: 'act'; roundId: string; seq: number; action: GoAction }
  | { cmd: 'ready' }
  | { cmd: 'back' }
  | { cmd: 'close' }
)
export type CommandInput = GoCommand extends infer C ? (C extends GoCommand ? Omit<C, 'id'> : never) : never

export type ServerError =
  | GoError
  | 'notConfigured' | 'notLive' | 'badRequest' | 'busy' | 'failed'
  | 'login' | 'unknownProfile' | 'noPin' | 'pinExists' | 'badPin' | 'wrongPin' | 'pinLocked' | 'badAdminCode' | 'noAdminCode'
  | 'noTable' | 'tableOpen' | 'notSeated' | 'seatTaken' | 'notHost' | 'roundRunning' | 'noRound' | 'tooFew' | 'tableFull'
  | 'outdated' | 'noSeason' | 'notSaved'

export type SeatView = { playerId: string; seat: number; isBot: boolean; online: boolean }

export type TableView = {
  id: string
  version: number
  isTest: boolean
  stake: number
  level: BotLevel
  seats: SeatView[]
  host: string
  roundNo: number
  /** Cards are being played; otherwise players may come and go. */
  running: boolean
  round: RoundView | null
  /** Who wants to go on after a hand. */
  ready: string[]
  /** The finished round for result screen and statistics. */
  record: RoundRecord | null
  /** When the server has something to do without anybody moving (server time). */
  dueAt: number | null
}

export type TableResponse = {
  /** Server time, for the countdown. */
  now: number
  /** The profile this device is logged in with. */
  me: string | null
  table: TableView | null
  error?: ServerError
}
export type LoginResponse =
  | { ok: true; playerId: string; token: string }
  | { ok: false; error: ServerError; left?: number; lockedUntil?: number; now: number }

export const TOKEN_HEADER = 'x-go-token'
export const TEST_HEADER = 'x-go-test'
