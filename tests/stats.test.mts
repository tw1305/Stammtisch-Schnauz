// Statistics: filter "Am Tisch / Online" and long histories — run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  clearStatsCache, computeBalanceTimeline, computeHeadToHead, computePlayerStats, computePlayerTotals, computeScopeSummary,
  computeSeasonAchievements, computeSeasonBalances,
} from '../lib/stats.ts'

type Row = Record<string, unknown>
type Tables = Record<string, Row[]>

/** Answers like PostgREST: filters, order, embedded round, and never more than 1000 rows at once. */
function fakeDb(tables: Tables, withoutMode = false) {
  const from = (table: string) => {
    let rows = [...tables[table]]
    let error: { message: string } | null = null
    let range: [number, number] = [0, Infinity]
    const q = {
      select(cols: string) {
        if (cols.includes('round:rounds')) rows = rows.map(r => ({ ...r, round: tables.rounds.find(x => x.id === r.round_id) }))
        return q
      },
      eq(c: string, v: unknown) {
        if (c === 'mode' && withoutMode) error = { message: 'column sessions.mode does not exist' }
        rows = rows.filter(r => r[c] === v)
        return q
      },
      gt(c: string, v: number) { rows = rows.filter(r => (r[c] as number) > v); return q },
      in(c: string, vs: unknown[]) { const set = new Set(vs); rows = rows.filter(r => set.has(r[c])); return q },
      order(c: string) { rows.sort((a, b) => (String(a[c]) < String(b[c]) ? -1 : 1)); return q },
      range(a: number, b: number) { range = [a, b]; return q },
      then(ok: (v: unknown) => unknown) { return Promise.resolve({ data: error ? null : rows.slice(range[0], Math.min(range[1] + 1, range[0] + 1000)), error }).then(ok) },
    }
    return q
  }
  clearStatsCache()
  return { from } as never
}

const id = (p: string, n: number) => `${p}${String(n).padStart(5, '0')}`
const PLAYERS = ['a', 'b', 'c'].map(x => ({ id: x, name: x.toUpperCase(), is_active: true }))

/** `n` rounds with three players, `a` wins every other one. Every third session is online. */
function history(n: number): Tables {
  const t: Tables = { players: PLAYERS, seasons: [{ id: 's1' }], sessions: [], rounds: [], round_players: [], round_fires: [] }
  const add = (session: string, k: number, number: number, change: [number, number, number], winner: string | null, online: boolean) => {
    const at = new Date(Date.UTC(2026, 0, 1) + k * 60_000).toISOString()
    const rid = id('r', k)
    t.rounds.push({ id: rid, session_id: session, round_number: number, winner_id: winner, started_at: at, stake: 3, status: 'completed', go_round_id: online ? `go-${k}` : null })
    PLAYERS.forEach((p, i) => t.round_players.push({
      id: id('p', k * 3 + i), round_id: rid, player_id: p.id, is_winner: p.id === winner, was_first_eliminated: p.id === 'c' && !!winner,
      was_revived: false, revives_given: 0, reached_final: p.id !== 'c' && !!winner, balance_change: change[i],
    }))
    if (online) t.round_fires.push({ id: id('f', k), round_id: rid, session_id: session, player_id: 'b' })
  }
  t.sessions.push({ id: 'vortrag', season_id: 's1', started_at: '2025-12-31T00:00:00Z', status: 'completed', mode: 'offline' })
  add('vortrag', 0, 0, [10, -10, 0], null, false)
  for (let k = 1; k <= n; k++) {
    const s = Math.floor((k - 1) / 5)
    const online = s % 3 === 2
    const sid = id('s', s)
    if ((k - 1) % 5 === 0) t.sessions.push({ id: sid, season_id: 's1', started_at: new Date(Date.UTC(2026, 0, 1) + k * 60_000).toISOString(), status: 'completed', mode: online ? 'online' : 'offline' })
    const a = k % 2 === 0
    add(sid, k, ((k - 1) % 5) + 1, a ? [6, -3, -3] : [-3, 6, -3], a ? 'a' : 'b', online)
  }
  return t
}

test('Filter: Tisch und Online ergeben zusammen alles, der Saldovortrag zählt zum Tisch', async () => {
  const db = fakeDb(history(30)) // sessions 0-5, 2 and 5 online
  for (const seasonId of ['s1', 'all']) {
    const [all, offline, online] = await Promise.all((['all', 'offline', 'online'] as const).map(mode => computePlayerStats(db, { seasonId, mode })))
    const of = (l: typeof all, p: string) => l.find(s => s.player.id === p)!
    assert.deepEqual([of(all, 'a').rounds_played, of(offline, 'a').rounds_played, of(online, 'a').rounds_played], [30, 20, 10])
    for (const p of ['a', 'b', 'c']) {
      for (const k of ['total_balance', 'wins', 'fires', 'first_bloods', 'final_appearances', 'first_eliminations'] as const) {
        assert.equal(of(offline, p)[k] + of(online, p)[k], of(all, p)[k], `${p} ${k}`)
      }
    }
    assert.equal(of(online, 'a').balance_history.length, 10)
    assert.equal(of(offline, 'a').balance_history[0], 10, 'Vortrag')
    assert.equal(of(online, 'b').fires, 10)
    assert.equal(of(offline, 'b').fires, 0)
  }
  const [all, offline, online] = await Promise.all((['all', 'offline', 'online'] as const).map(m => computeScopeSummary(db, 's1', m)))
  assert.deepEqual([all.rounds, offline.rounds, online.rounds], [30, 20, 10])
  assert.deepEqual([all.sessions, offline.sessions, online.sessions], [6, 4, 2])
  assert.deepEqual([all.fires, offline.fires, online.fires], [10, 0, 10])
  assert.ok((await computeSeasonAchievements(db, 'online')).b.some(x => x.label === 'Burning Man'))
  assert.ok(!Object.values(await computeSeasonAchievements(db, 'offline')).flat().some(x => x.label === 'Burning Man'))
})

test('Filter: ohne Online-Runden leer, vor der Migration zählt alles zum Tisch', async () => {
  const h = history(10)
  assert.deepEqual(await computePlayerStats(fakeDb(h), { seasonId: 'all', mode: 'online' }), [])
  const old = fakeDb(h, true)
  assert.deepEqual(await computeScopeSummary(old, 's1', 'offline'), await computeScopeSummary(old, 's1'))
  assert.equal((await computeScopeSummary(old, 's1', 'online')).rounds, 0)
})

test('Lange Geschichte: Bilanz-Verlauf und Head-to-Head bleiben über 1000 Zeilen vollständig', async () => {
  const n = 1240
  const db = fakeDb(history(n))
  const line = await computeBalanceTimeline(db, 'a')
  assert.equal(line.length, 1 + n / 5)
  assert.equal(line.at(-1)!.cumulative, 10 + (n / 2) * 6 - (n / 2) * 3)
  assert.equal(line.at(-1)!.cumulative, (await computeSeasonBalances(db, 's1')).a)
  assert.deepEqual((await computeHeadToHead(db, 'a')).map(h => [h.opponent.id, h.games, h.myWins, h.theirWins]).sort(), [['b', n, n / 2, n / 2], ['c', n, n / 2, 0]])
})

test('Werte vor einer Online-Runde: Serie, Summen und Saldo ohne sie', async () => {
  const h = history(14)
  h.round_players.filter(p => p.round_id === id('r', 14) || p.round_id === id('r', 13)).forEach(p => { p.is_winner = p.player_id === 'a' })
  const db = fakeDb(h) // round 14 is online, `a` has won the last three
  const [after, before] = [(await computePlayerTotals(db, ['a'])).get('a')!, (await computePlayerTotals(db, ['a'], 'go-14')).get('a')!]
  assert.deepEqual([after.streak, before.streak], [3, 2])
  assert.deepEqual([after.rounds - before.rounds, after.wins - before.wins], [1, 1])
  assert.equal((await computeSeasonBalances(db, 's1')).a - (await computeSeasonBalances(db, 's1', 'go-14')).a, 6)
})
