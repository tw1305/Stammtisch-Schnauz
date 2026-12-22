/** Schnauz Go server: the store in Supabase (supabase/migrations/20261222_schnauz_go.sql). */
import type { SupabaseClient } from '@supabase/supabase-js'
import { PIN_LOCK_MS, PIN_TRIES } from '../config.ts'
import type { GoStore, GoTable } from './store.ts'

type Row = {
  id: string; is_test: boolean; status: GoTable['status']; stake: number; session_id: string | null; version: number
  state: GoTable['state']
  go_seats: { player_id: string; seat: number; is_bot: boolean; last_seen: string }[]
}

const toTable = (r: Row): GoTable => ({
  id: r.id, isTest: r.is_test, status: r.status, stake: r.stake, sessionId: r.session_id, version: r.version, state: r.state,
  seats: r.go_seats.map(s => ({ playerId: s.player_id, seat: s.seat, isBot: s.is_bot, lastSeen: Date.parse(s.last_seen) })),
})
const toRow = (t: GoTable) => ({
  status: t.status, stake: t.stake, session_id: t.sessionId, state: t.state,
  seats: t.seats.map(s => ({ player_id: s.playerId, seat: s.seat, is_bot: s.isBot, last_seen: new Date(s.lastSeen).toISOString() })),
})

export function supabaseStore(db: SupabaseClient): GoStore {
  /** Unwraps a result; database errors stop the request. */
  async function run<T>(q: PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>): Promise<T> {
    const { data, error } = await q
    if (error) throw new Error(`${error.code ?? ''} ${error.message}`.trim())
    return data as T
  }
  const pin = (playerId: string, isTest: boolean) => ({ player_id: playerId, is_test: isTest })

  return {
    async openTable(isTest) {
      const row = await run<Row | null>(db.from('go_tables').select('*, go_seats(player_id, seat, is_bot, last_seen)').eq('is_test', isTest).eq('status', 'open').maybeSingle())
      return row && toTable(row)
    },
    createTable: t => run(db.rpc('go_open_table', { p_id: t.id, p_is_test: t.isTest, p_table: toRow(t) })),
    saveTable: t => run(db.rpc('go_save_table', { p_id: t.id, p_version: t.version, p_table: toRow(t) })),
    async touch(tableId, playerId, now) {
      await run(db.from('go_seats').update({ last_seen: new Date(now).toISOString() }).eq('table_id', tableId).eq('player_id', playerId))
    },
    async messages(tableId, after, limit) {
      const rows = await run<{ id: number; player_id: string; kind: 'text' | 'emoji'; body: string; created_at: string }[]>(
        db.from('go_messages').select('id, player_id, kind, body, created_at').eq('table_id', tableId).gt('id', after).order('id', { ascending: false }).limit(limit)
      )
      return rows.reverse().map(m => ({ id: m.id, playerId: m.player_id, kind: m.kind, body: m.body, at: Date.parse(m.created_at) }))
    },
    async addMessage(tableId, m) {
      const row = { table_id: tableId, player_id: m.playerId, kind: m.kind, body: m.body, created_at: new Date(m.at).toISOString() }
      return (await run<{ id: number }>(db.from('go_messages').insert(row).select('id').single())).id
    },
    async messagesSince(tableId, playerId, since) {
      return (await run<unknown[]>(db.from('go_messages').select('id').eq('table_id', tableId).eq('player_id', playerId).gt('created_at', new Date(since).toISOString()))).length
    },
    async profiles() {
      return (await run<{ id: string }[]>(db.from('players').select('id').eq('is_active', true))).map(p => p.id)
    },
    async hasSeason() {
      return (await run<unknown[]>(db.from('seasons').select('id').eq('status', 'active').limit(1))).length > 0
    },
    recordRound: (tableId, rec) => run(db.rpc('go_record_round', { p_table: tableId, p_record: rec })),
    async hasPin(playerId, isTest) {
      return (await run<unknown[]>(db.from('go_player_pins').select('player_id').match(pin(playerId, isTest)))).length > 0
    },
    async createPin(playerId, isTest, pinHash, tokenHash) {
      const { error } = await db.from('go_player_pins').insert({ ...pin(playerId, isTest), pin_hash: pinHash, token_hash: tokenHash })
      if (error && error.code !== '23505') throw new Error(`${error.code} ${error.message}`)
      return !error
    },
    async pinAttempt(playerId, isTest) {
      const r = await run<{ allowed: boolean; pin_hash: string | null; left: number; locked_until: string | null } | null>(
        db.rpc('go_pin_attempt', { p_player: playerId, p_is_test: isTest, p_max: PIN_TRIES, p_lock_seconds: PIN_LOCK_MS / 1000 })
      )
      return r && { allowed: r.allowed, pinHash: r.pin_hash, left: r.left, lockedUntil: r.locked_until ? Date.parse(r.locked_until) : null }
    },
    async login(playerId, isTest, tokenHash) {
      await run(db.from('go_player_pins').update({ token_hash: tokenHash, failed: 0, locked_until: null }).match(pin(playerId, isTest)))
    },
    async playerByToken(tokenHash, isTest) {
      const row = await run<{ player_id: string } | null>(db.from('go_player_pins').select('player_id').eq('token_hash', tokenHash).eq('is_test', isTest).maybeSingle())
      return row?.player_id ?? null
    },
    async deletePin(playerId, isTest) {
      await run(db.from('go_player_pins').delete().match(pin(playerId, isTest)))
    },
  }
}
