/** Schnauz Go server: what is stored, and the few operations the game needs from a database. */
import type { BotLevel } from '../bots.ts'
import type { RoundState } from '../engine.ts'
import type { ChatMessage } from '../api.ts'
import type { RoundRecord } from '../record.ts'

export type Seat = { playerId: string; seat: number; isBot: boolean; lastSeen: number }

export type GoTable = {
  id: string
  isTest: boolean
  status: 'open' | 'closed'
  stake: number
  sessionId: string | null
  /** Counts up with every change; saving only works on top of the version that was read. */
  version: number
  seats: Seat[]
  state: {
    opener: string
    host: string
    level: BotLevel
    roundNo: number
    /** Full state with all hidden cards. Leaves the server only through viewFor(). */
    round: RoundState | null
    /** When the bot whose turn it is will move. */
    botAt: number | null
    ready: string[]
    /** Test tables: who has stopped the clock, and when. Missing in tables from before. */
    paused?: { by: string; at: number } | null
    /** Ids of the latest commands. */
    recent: string[]
    /** Round that was running when the table was closed; only for finding out later what happened. */
    aborted?: RoundState | null
    /** Id of the last round written to the statistics. */
    recorded: string | null
  }
}

export type PinAttempt = { allowed: boolean; pinHash: string | null; left: number; lockedUntil: number | null }

export interface GoStore {
  openTable(isTest: boolean): Promise<GoTable | null>
  /** False if there already is an open table. */
  createTable(t: GoTable): Promise<boolean>
  /** False if somebody else has saved since `t.version` was read. */
  saveTable(t: GoTable): Promise<boolean>
  touch(tableId: string, playerId: string, now: number): Promise<void>

  /** The latest messages after `after`, oldest first. */
  messages(tableId: string, after: number, limit: number): Promise<ChatMessage[]>
  addMessage(tableId: string, m: Omit<ChatMessage, 'id'>): Promise<number>
  /** How many messages this player has written since then. */
  messagesSince(tableId: string, playerId: string, since: number): Promise<number>

  /** Ids of the profiles that may play. */
  profiles(): Promise<string[]>
  hasSeason(): Promise<boolean>
  /** Writes a finished round once and returns its session. */
  recordRound(tableId: string, rec: RoundRecord): Promise<string>

  hasPin(playerId: string, isTest: boolean): Promise<boolean>
  /** False if the profile already has a PIN. */
  createPin(playerId: string, isTest: boolean, pinHash: string, tokenHash: string): Promise<boolean>
  /** Counts the attempt before the PIN is checked. Null: no PIN set. */
  pinAttempt(playerId: string, isTest: boolean): Promise<PinAttempt | null>
  /** PIN was right: clears the attempts, and this device replaces the previous one. */
  login(playerId: string, isTest: boolean, tokenHash: string): Promise<void>
  playerByToken(tokenHash: string, isTest: boolean): Promise<string | null>
  deletePin(playerId: string, isTest: boolean): Promise<void>
}
