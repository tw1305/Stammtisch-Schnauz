/**
 * Schnauz Go server: what can happen at a table, as pure functions on GoTable
 * (no database, no clock; both come in from service.ts and the tests).
 */
import { botMove } from '../bots.ts'
import type { GoCommand, ServerError, TableView } from '../api.ts'
import { ABANDONED_AFTER_MS, BOT_THINK_MS, LATE_MS, OFFLINE_AFTER_MS, SEATS } from '../config.ts'
import { applyAction, applyTimeout, createRound, markPresent, startNextHand, toMove, type Ctx, type RoundState } from '../engine.ts'
import { toRoundRecord } from '../record.ts'
import { viewFor } from '../view.ts'
import type { GoTable, Seat } from './store.ts'

export type Change = { ok: true; table: GoTable } | { ok: false; error: ServerError }

const fail = (error: ServerError): Change => ({ ok: false, error })
const done = (table: GoTable): Change => ({ ok: true, table })
const edit = (t: GoTable, state: Partial<GoTable['state']>, more: Partial<GoTable> = {}): GoTable => ({ ...t, ...more, state: { ...t.state, ...state } })

export const isRunning = (t: GoTable) => !!t.state.round && t.state.round.phase !== 'finished'
/** A real round that hasn't reached the statistics yet: nothing may replace it before. */
const isUnsaved = (t: GoTable) => !t.isTest && t.state.round?.phase === 'finished' && t.state.recorded !== t.state.round.id
const bySeat = (seats: Seat[]) => [...seats].sort((a, b) => a.seat - b.seat)
const isOnline = (s: Seat, now: number) => s.isBot || now - s.lastSeen < OFFLINE_AFTER_MS
const seatOf = (t: GoTable, playerId: string) => t.seats.find(s => s.playerId === playerId)

/** The next human clockwise after a seat, if possible one who is there. */
function nextHuman(seats: Seat[], afterSeat: number, now: number): string | null {
  const humans = seats.filter(s => !s.isBot).sort((a, b) => ((a.seat - afterSeat - 1 + SEATS) % SEATS) - ((b.seat - afterSeat - 1 + SEATS) % SEATS))
  return (humans.find(s => isOnline(s, now)) ?? humans[0])?.playerId ?? null
}

/** Who runs the table. Between rounds somebody else takes over if the host has disappeared. */
export function hostOf(t: GoTable, now: number): string {
  const host = seatOf(t, t.state.host)
  if (host && (isRunning(t) || isOnline(host, now))) return host.playerId
  return nextHuman(t.seats, host?.seat ?? -1, now) ?? t.state.host
}

export function newTable(id: string, isTest: boolean, playerId: string, stake: number, now: number): GoTable {
  return {
    id, isTest, status: 'open', stake, sessionId: null, version: 1,
    seats: [{ playerId, seat: 0, isBot: false, lastSeen: now }],
    state: { opener: playerId, host: playerId, level: 'normal', roundNo: 0, round: null, botAt: null, ready: [], recent: [], recorded: null },
  }
}

/** Puts a new round state on the table and plans the move of a bot. */
function withRound(t: GoTable, round: RoundState, ctx: Ctx): GoTable {
  const mover = toMove(round)
  const last = round.log.at(-1)?.type
  const pause = last === 'knock' || last === 'newMiddle' ? 1300 : last === 'deal' ? 700 : 0
  return edit(t, {
    round,
    botAt: mover && seatOf(t, mover)?.isBot ? ctx.now + BOT_THINK_MS + ctx.random(1000) + pause : null,
    ready: round.phase === 'handover' ? t.state.ready : [],
  })
}

/** Everybody who still plays and is there wants to go on. */
function allReady(t: GoTable, r: RoundState): boolean {
  const waiting = r.players.filter(p => !p.out && !p.away && seatOf(t, p.id)?.isBot === false).map(p => p.id)
  return waiting.length > 0 && waiting.every(id => t.state.ready.includes(id))
}

/** Whatever is due by the server's clock. Returns the same object if nothing is. */
export function advance(t: GoTable, ctx: Ctx): GoTable {
  if (t.status !== 'open') return t
  const seen = Math.max(0, ...t.seats.filter(s => !s.isBot).map(s => s.lastSeen))
  if (ctx.now - seen >= ABANDONED_AFTER_MS) return close(t)
  const r = t.state.round
  if (!r || !isRunning(t) || t.state.paused) return t

  if (r.phase === 'handover') {
    if (ctx.now < r.deadline! && !allReady(t, r)) return t
    const next = startNextHand(r, ctx)
    return next.ok ? withRound(edit(t, { ready: [] }), next.state, ctx) : t
  }
  const mover = toMove(r)!
  if (t.state.botAt !== null) {
    if (ctx.now < t.state.botAt) return t
    const move = botMove(viewFor(r, mover), t.state.level, ctx.random)
    const next = move && applyAction(r, mover, move, ctx)
    if (next && next.ok) return withRound(t, next.state, ctx)
  }
  if (ctx.now < r.deadline! + LATE_MS) return t
  const next = applyTimeout(r, ctx)
  return next.ok ? withRound(t, next.state, ctx) : t
}

/** Closes the table. A finished round stays, in case it still has to be written to the statistics. */
function close(t: GoTable): GoTable {
  return edit(t, { round: isRunning(t) ? null : t.state.round, aborted: isRunning(t) ? t.state.round : null, botAt: null, ready: [], paused: null }, { status: 'closed' })
}

function start(t: GoTable, playerId: string, roundId: string, ctx: Ctx): Change {
  if (isRunning(t)) return fail('roundRunning')
  if (hostOf(t, ctx.now) !== playerId) return fail('notHost')
  const prev = t.state.round
  if (isUnsaved(t)) return fail('notSaved')
  // Whoever has left without standing up doesn't hold up the others.
  const seats = bySeat(t.seats.filter(s => s.playerId === playerId || isOnline(s, ctx.now)))
  if (seats.length < 2) return fail('tooFew')
  const ids = seats.map(s => s.playerId)
  const dealerId = [prev?.firstOut, prev ? null : t.state.opener, playerId].find((id): id is string => !!id && ids.includes(id))!
  const round = createRound({ id: roundId, playerIds: ids, dealerId, stake: t.stake }, ctx)
  return done(withRound(edit(t, { host: playerId, roundNo: t.state.roundNo + 1 }, { seats }), round, ctx))
}

function sit(t: GoTable, playerId: string, seat: number, now: number): Change {
  if (isRunning(t)) return fail('roundRunning')
  const there = t.seats.find(s => s.seat === seat)
  if (there && !there.isBot && there.playerId !== playerId) return fail('seatTaken')
  // A bot gives way, both on this seat and when it plays under this profile.
  const seats = t.seats.filter(s => s.seat !== seat && s.playerId !== playerId)
  return done({ ...t, seats: bySeat([...seats, { playerId, seat, isBot: false, lastSeen: now }]) })
}

function leave(t: GoTable, playerId: string, now: number): Change {
  if (isRunning(t)) return fail('roundRunning')
  const mine = seatOf(t, playerId)
  if (!mine) return fail('notSeated')
  const seats = t.seats.filter(s => s !== mine)
  const host = t.state.host === playerId ? nextHuman(seats, mine.seat, now) : t.state.host
  if (!seats.some(s => !s.isBot) || !host) return isUnsaved(t) ? fail('notSaved') : done(close({ ...t, seats }))
  return done(edit(t, { host }, { seats }))
}

/** Stops the clock, or lets it go on with exactly the time that was left. */
function pause(t: GoTable, playerId: string, on: boolean, now: number): Change {
  const { round, botAt, paused } = t.state
  if (!t.isTest) return fail('badRequest')
  if (!round || !isRunning(t)) return fail('noRound')
  if (on === !!paused) return done(t)
  if (!paused) return done(edit(t, { paused: { by: playerId, at: now } }))
  const gone = now - paused.at
  return done(edit(t, {
    paused: null,
    round: { ...round, deadline: round.deadline && round.deadline + gone },
    botAt: botAt && botAt + gone,
  }))
}

/** `profiles`: everybody a bot may play as. `newId`: id for a new round. */
export function runCommand(t: GoTable, playerId: string, c: GoCommand, env: Ctx & { profiles: string[]; newId: string }): Change {
  const { round } = t.state
  if (c.cmd === 'open') return fail('tableOpen')
  if (c.cmd === 'sit') return sit(t, playerId, c.seat, env.now)
  if (!seatOf(t, playerId)) return fail('notSeated')
  const host = hostOf(t, env.now) === playerId
  if (t.state.paused && (c.cmd === 'act' || c.cmd === 'ready' || c.cmd === 'back')) return fail('paused')

  switch (c.cmd) {
    case 'leave':
      return leave(t, playerId, env.now)
    case 'stake':
      if (isRunning(t)) return fail('roundRunning')
      return host ? done({ ...t, stake: c.stake }) : fail('notHost')
    case 'addBot': {
      if (!t.isTest) return fail('badRequest')
      if (isRunning(t)) return fail('roundRunning')
      const free = Array.from({ length: SEATS }, (_, i) => i).find(i => !t.seats.some(s => s.seat === i))
      const pool = env.profiles.filter(id => !seatOf(t, id))
      if (free === undefined || pool.length === 0) return fail('tableFull')
      return done({ ...t, seats: bySeat([...t.seats, { playerId: pool[env.random(pool.length)], seat: free, isBot: true, lastSeen: env.now }]) })
    }
    case 'removeBot':
      if (isRunning(t)) return fail('roundRunning')
      if (!seatOf(t, c.playerId)?.isBot) return fail('badRequest')
      return done({ ...t, seats: t.seats.filter(s => s.playerId !== c.playerId) })
    case 'level':
      return t.isTest ? done(edit(t, { level: c.level })) : fail('badRequest')
    case 'start':
      return start(t, playerId, env.newId, env)
    case 'act': {
      if (!round || !isRunning(t)) return fail('noRound')
      if (round.id !== c.roundId || round.seq !== c.seq) return fail('outdated')
      const next = applyAction(round, playerId, c.action, env)
      return next.ok ? done(withRound(t, next.state, env)) : fail(next.error)
    }
    case 'ready': {
      if (round?.phase !== 'handover') return fail('outdated')
      const next = edit(t, { ready: [...new Set([...t.state.ready, playerId])] })
      return done(allReady(next, round) ? advance(next, env) : next)
    }
    case 'back': {
      if (!round || !isRunning(t)) return done(t)
      const next = markPresent(round, playerId, env)
      return done(next === round ? t : withRound(t, next, env))
    }
    case 'pause':
      return pause(t, playerId, c.on, env.now)
    case 'close':
      if (!t.isTest && (!host || isRunning(t))) return fail(host ? 'roundRunning' : 'notHost')
      return isUnsaved(t) ? fail('notSaved') : done(close(t))
  }
}

/** What this player (or, with null, a spectator) may know about the table. */
export function tableView(t: GoTable, playerId: string | null, now: number): TableView {
  const { round, botAt, level, roundNo, ready } = t.state
  const paused = isRunning(t) ? t.state.paused : null
  const view = round && viewFor(round, playerId)
  return {
    id: t.id, version: t.version, isTest: t.isTest, stake: t.stake, level, roundNo, ready,
    seats: bySeat(t.seats).map(s => ({ playerId: s.playerId, seat: s.seat, isBot: s.isBot, online: isOnline(s, now) })),
    host: hostOf(t, now),
    running: isRunning(t),
    round: view && paused ? { ...view, deadline: null } : view,
    paused: paused ? { by: paused.by, left: Math.max(0, round!.deadline! - paused.at) } : null,
    record: round?.phase === 'finished' ? toRoundRecord(round) : null,
    saved: !!round && t.state.recorded === round.id,
    sessionId: t.sessionId,
    dueAt: !isRunning(t) || paused ? null : botAt ?? round!.deadline! + (round!.phase === 'handover' ? 0 : LATE_MS),
  }
}
