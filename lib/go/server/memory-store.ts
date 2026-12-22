/** Schnauz Go server: the store in memory, for tests and for trying things out without the database. */
import { PIN_LOCK_MS, PIN_TRIES } from '../config.ts'
import type { ChatMessage } from '../api.ts'
import type { RoundRecord } from '../record.ts'
import type { GoStore, GoTable } from './store.ts'

type Pin = { hash: string; token: string | null; failed: number; lockedUntil: number | null }

export function memoryStore(opts: { profiles: () => Promise<string[]> | string[]; now?: () => number; season?: boolean }): GoStore & {
  tables: Map<string, GoTable>
  records: Map<string, RoundRecord>
} {
  const { now = Date.now } = opts
  const tables = new Map<string, GoTable>()
  const records = new Map<string, RoundRecord>()
  const pins = new Map<string, Pin>()
  const chat: (ChatMessage & { tableId: string })[] = []
  let nextMessage = 1
  const key = (id: string, isTest: boolean) => `${id}:${isTest}`
  const open = (isTest: boolean) => [...tables.values()].find(t => t.isTest === isTest && t.status === 'open')

  return {
    tables,
    records,
    async openTable(isTest) {
      const t = open(isTest)
      return t ? structuredClone(t) : null
    },
    async createTable(t) {
      if (open(t.isTest)) return false
      tables.set(t.id, structuredClone(t))
      return true
    },
    async saveTable(t) {
      const old = tables.get(t.id)
      if (!old || old.version !== t.version) return false
      const next = structuredClone({ ...t, version: t.version + 1 })
      for (const s of next.seats) s.lastSeen = Math.max(s.lastSeen, old.seats.find(o => o.playerId === s.playerId)?.lastSeen ?? 0)
      tables.set(t.id, next)
      if (next.status === 'closed') for (let i = chat.length - 1; i >= 0; i--) if (chat[i].tableId === t.id) chat.splice(i, 1)
      return true
    },
    async touch(id, playerId, at) {
      const seat = tables.get(id)?.seats.find(s => s.playerId === playerId)
      if (seat) seat.lastSeen = at
    },
    async messages(id, after, limit) {
      return chat.filter(m => m.tableId === id && m.id > after).slice(-limit).map(m => ({ id: m.id, playerId: m.playerId, kind: m.kind, body: m.body, at: m.at }))
    },
    async addMessage(id, m) {
      chat.push({ ...m, id: nextMessage, tableId: id })
      return nextMessage++
    },
    async messagesSince(id, playerId, since) {
      return chat.filter(m => m.tableId === id && m.playerId === playerId && m.at > since).length
    },
    async profiles() {
      return opts.profiles()
    },
    async hasSeason() {
      return opts.season ?? true
    },
    async recordRound(id, rec) {
      if (tables.get(id)!.isTest) throw new Error('Runden an Test-Tischen werden nicht gespeichert')
      records.set(rec.round.go_round_id, rec)
      return `session-${id}`
    },
    async hasPin(id, isTest) {
      return pins.has(key(id, isTest))
    },
    async createPin(id, isTest, hash, token) {
      if (pins.has(key(id, isTest))) return false
      pins.set(key(id, isTest), { hash, token, failed: 0, lockedUntil: null })
      return true
    },
    async pinAttempt(id, isTest) {
      const p = pins.get(key(id, isTest))
      if (!p) return null
      if (p.lockedUntil !== null && p.lockedUntil > now()) return { allowed: false, pinHash: null, left: 0, lockedUntil: p.lockedUntil }
      p.failed = (p.lockedUntil !== null ? 0 : p.failed) + 1
      p.lockedUntil = p.failed >= PIN_TRIES ? now() + PIN_LOCK_MS : null
      return { allowed: true, pinHash: p.hash, left: PIN_TRIES - p.failed, lockedUntil: p.lockedUntil }
    },
    async login(id, isTest, token) {
      const p = pins.get(key(id, isTest))
      if (p) Object.assign(p, { token, failed: 0, lockedUntil: null })
    },
    async playerByToken(token, isTest) {
      for (const [k, p] of pins) if (p.token === token && k.endsWith(`:${isTest}`)) return k.split(':')[0]
      return null
    },
    async deletePin(id, isTest) {
      pins.delete(key(id, isTest))
    },
  }
}
