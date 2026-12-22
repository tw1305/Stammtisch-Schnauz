/**
 * Schnauz Go against bots: writes finished rounds into the LOCAL test database
 * (lib/supabase/testdb.ts), so statistics and balances can be checked in test mode.
 * Refuses to run outside test mode: these rounds must never reach the real tables.
 */
import { createClient, isTestMode } from '@/lib/supabase/client'
import { clearStatsCache } from '@/lib/stats'
import type { RoundRecord } from './record'

const running = new Map<string, Promise<string>>()

/** Stores the round once (however often it is called) and returns its session. */
export function saveTestRound(rec: RoundRecord, table: { seasonId: string; sessionId: string | null }): Promise<string> {
  const key = rec.round.go_round_id
  const known = running.get(key)
  if (known) return known
  const p = save(rec, table)
  running.set(key, p)
  p.catch(() => running.delete(key))
  return p
}

async function save(rec: RoundRecord, table: { seasonId: string; sessionId: string | null }): Promise<string> {
  if (!isTestMode()) throw new Error('Runden gegen Bots werden nur im Testmodus gespeichert')
  const db = createClient()

  const { data: done } = await db.from('rounds').select('session_id').eq('go_round_id', rec.round.go_round_id).limit(1)
  if (done?.[0]) return done[0].session_id as string

  let sessionId = table.sessionId
  if (sessionId) {
    // The test data may have been reset meanwhile.
    const { data } = await db.from('sessions').select('id').eq('id', sessionId).limit(1)
    if (!data?.length) sessionId = null
  }
  if (sessionId) {
    await db.from('sessions').update({ ended_at: rec.round.ended_at }).eq('id', sessionId)
  } else {
    // Never "active": an active session would take over the table on the Spiel page.
    const { data, error } = await db
      .from('sessions')
      .insert({ season_id: table.seasonId, mode: 'online', status: 'completed', started_at: rec.round.started_at, ended_at: rec.round.ended_at })
      .select()
      .single()
    if (error || !data) throw new Error('Session konnte nicht gespeichert werden')
    sessionId = data.id as string
  }

  const { data: last } = await db.from('rounds').select('round_number').eq('session_id', sessionId).order('round_number', { ascending: false }).limit(1)
  const { data: round, error } = await db
    .from('rounds')
    .insert({ ...rec.round, session_id: sessionId, round_number: (last?.[0]?.round_number ?? 0) + 1 })
    .select()
    .single()
  if (error || !round) throw new Error('Runde konnte nicht gespeichert werden')
  await db.from('round_players').insert(rec.players.map(p => ({ ...p, round_id: round.id })))
  if (rec.fires.length > 0) {
    await db.from('round_fires').insert(rec.fires.map(f => ({ ...f, round_id: round.id, session_id: sessionId })))
  }
  clearStatsCache()
  return sessionId
}
