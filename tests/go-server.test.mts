// Schnauz Go server without a database (docs/schnauz-go-prompt.md, section 5) — run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { CommandInput, GoCommand, GoSignal, TableResponse } from '../lib/go/api.ts'
import { ABANDONED_AFTER_MS, CHAT_LIMIT, CHAT_WINDOW_MS, LATE_MS, OFFLINE_AFTER_MS, PIN_LOCK_MS } from '../lib/go/config.ts'
import type { GoAction } from '../lib/go/engine.ts'
import { seededRandomInt } from '../lib/go/random.ts'
import { AWAY_TURN_MS, HANDOVER_MS, TURN_MS } from '../lib/go/rules.ts'
import { parseCommand, parseMessage } from '../lib/go/server/commands.ts'
import { memoryStore } from '../lib/go/server/memory-store.ts'
import { checkPin, hashPin } from '../lib/go/server/pin.ts'
import { createService } from '../lib/go/server/service.ts'
import { serverText } from '../lib/go/text.ts'

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [A, B, C, D] = [1, 2, 3, 4].map(uuid)

function setup({ live = false, isTest = true, adminCode = 'ein-langer-code', seed = 1 } = {}) {
  const clock = { now: 1_000_000 }
  const now = () => clock.now
  const store = memoryStore({ profiles: () => Array.from({ length: 12 }, (_, i) => uuid(i + 1)), now })
  const signals: GoSignal[] = []
  const make = () => createService({ store, random: seededRandomInt(seed), now, live, adminCode, notify: s => signals.push(s) })
  const go = make()
  let n = 1000
  const send = (token: string | null, c: CommandInput, id = uuid(n++)) => go.command(token, isTest, { id, ...c } as GoCommand)
  const look = (token: string | null) => go.view(token, isTest)
  const join = async (id: string) => {
    const r = await go.login(id, '1234', true, isTest)
    assert.ok(r.ok)
    return r.token
  }
  const good = async (p: Promise<TableResponse>) => {
    const r = await p
    assert.equal(r.error, undefined)
    return r
  }
  /** Table with a running round, `ids[0]` is host and first dealer. */
  const playing = async (ids: string[]) => {
    const tokens: Record<string, string> = {}
    for (const [i, id] of ids.entries()) {
      tokens[id] = await join(id)
      await good(send(tokens[id], i === 0 ? { cmd: 'open', stake: 3 } : { cmd: 'sit', seat: i }))
    }
    const r = await good(send(tokens[ids[0]], { cmd: 'start' }))
    return { tokens, r }
  }
  const act = async (token: string, action: GoAction, id?: string) => {
    const { table } = await look(token)
    return send(token, { cmd: 'act', roundId: table!.round!.id, seq: table!.round!.log.at(-1)!.seq, action }, id)
  }
  return { clock, signals, store, go, make, send, look, join, good, playing, act, isTest }
}
const mover = (r: TableResponse) => (r.table!.round!.phase === 'dealer' ? r.table!.round!.dealer : r.table!.round!.turn)!

test('PIN: gesalzen gespeichert, prüfbar, nie im Klartext', async () => {
  const [a, b] = await Promise.all([hashPin('1234'), hashPin('1234')])
  assert.notEqual(a, b)
  assert.match(a, /^[0-9a-f]{32}:[0-9a-f]{64}$/)
  assert.equal(await checkPin('1234', a), true)
  assert.equal(await checkPin('1235', a), false)
})

test('PIN: beim ersten Mal festlegen, danach anmelden; das neue Gerät löst das alte ab', async () => {
  const { go, look } = setup()
  assert.equal((await go.login(A, undefined, false, true) as { error: string }).error, 'noPin')
  assert.equal((await go.login(A, '12a4', true, true) as { error: string }).error, 'badPin')
  assert.equal((await go.login(uuid(99), '1234', true, true) as { error: string }).error, 'unknownProfile')
  const first = await go.login(A, '1234', true, true)
  assert.ok(first.ok)
  assert.equal((await go.login(A, '9999', true, true) as { error: string }).error, 'pinExists', 'eine PIN lässt sich nicht überschreiben')
  const second = await go.login(A, '1234', false, true)
  assert.ok(second.ok)
  assert.equal((await look(first.token)).me, null)
  assert.equal((await look(second.token)).me, A)
})

test('PIN: nach 5 Fehlversuchen 15 Minuten gesperrt, auch für die richtige PIN', async () => {
  const { go, join, clock } = setup()
  await join(A)
  for (let left = 4; left >= 1; left--) assert.deepEqual(await go.login(A, '0000', false, true), { ok: false, error: 'wrongPin', left, now: clock.now })
  const locked = { ok: false, error: 'pinLocked', lockedUntil: clock.now + PIN_LOCK_MS, now: clock.now }
  assert.deepEqual(await go.login(A, '0000', false, true), locked)
  assert.deepEqual(await go.login(A, '1234', false, true), locked)
  clock.now += PIN_LOCK_MS
  assert.equal((await go.login(A, '1234', false, true)).ok, true)
  assert.equal((await go.login(A, '0000', false, true) as { left: number }).left, 4, 'der Zähler beginnt neu')
})

test('PIN: viele gleichzeitige Versuche bringen nicht mehr als fünf', async () => {
  const { go, join } = setup()
  await join(A)
  const all = await Promise.all(Array.from({ length: 30 }, (_, i) => go.login(A, String(2000 + i), false, true)))
  assert.equal(all.filter(r => !r.ok && r.error === 'wrongPin').length, 4)
  assert.equal(all.filter(r => !r.ok && r.error === 'pinLocked').length, 26)
})

test('PIN zurücksetzen: nur mit Admin-Code, danach gilt die alte Anmeldung nicht mehr', async () => {
  const { go, join, look } = setup()
  const token = await join(A)
  assert.equal(await go.resetPin(A, 'falsch', true), 'badAdminCode')
  assert.equal(await go.resetPin(A, undefined, true), 'badAdminCode')
  assert.equal((await look(token)).me, A)
  assert.equal(await go.resetPin(A, 'ein-langer-code', true), null)
  assert.equal((await look(token)).me, null)
  assert.equal(await setup({ adminCode: '' }).go.resetPin(A, '', true), 'noAdminCode')
  assert.equal(await setup({ adminCode: 'kurz' }).go.resetPin(A, 'kurz', true), 'noAdminCode')
})

test('Ohne Freigabe nimmt der Server nur Test-Tische an', async () => {
  const { go } = setup({ live: false })
  assert.equal((await go.view(null, false)).error, 'notLive')
  assert.equal((await go.command(null, false, { id: uuid(5), cmd: 'open', stake: 3 })).error, 'notLive')
  assert.equal((await go.login(A, '1234', true, false) as { error: string }).error, 'notLive')
  assert.equal(await go.resetPin(A, 'ein-langer-code', false), 'notLive')
})

test('Lobby: öffnen, hinsetzen, Plätze, Einsatz, Gastgeber', async () => {
  const { send, join, good, look } = setup()
  const [a, b, c] = [await join(A), await join(B), await join(C)]
  assert.equal((await send(null, { cmd: 'open', stake: 3 })).error, 'login')
  assert.equal((await send('gefälscht', { cmd: 'open', stake: 3 })).error, 'login')
  assert.equal((await send(a, { cmd: 'sit', seat: 1 })).error, 'noTable')
  await good(send(a, { cmd: 'open', stake: 3 }))
  assert.equal((await send(b, { cmd: 'open', stake: 3 })).error, 'tableOpen')
  assert.equal((await send(b, { cmd: 'leave' })).error, 'notSeated')
  assert.equal((await send(b, { cmd: 'sit', seat: 0 })).error, 'seatTaken')
  assert.equal((await send(a, { cmd: 'start' })).error, 'tooFew')
  await good(send(b, { cmd: 'sit', seat: 5 }))
  await good(send(c, { cmd: 'sit', seat: 2 }))
  await good(send(b, { cmd: 'sit', seat: 6 })) // changes the seat, doesn't sit twice
  assert.deepEqual((await look(null)).table!.seats.map(s => [s.playerId, s.seat]), [[A, 0], [C, 2], [B, 6]])
  assert.equal((await send(b, { cmd: 'stake', stake: 9 })).error, 'notHost')
  assert.equal((await send(b, { cmd: 'start' })).error, 'notHost')
  assert.equal((await good(send(a, { cmd: 'stake', stake: 9 }))).table!.stake, 9)
  assert.equal((await good(send(a, { cmd: 'leave' }))).table!.host, C, 'der Nächste im Uhrzeigersinn übernimmt')
  await good(send(c, { cmd: 'leave' }))
  assert.equal((await good(send(b, { cmd: 'leave' }))).table, null, 'der Letzte schließt den Tisch')
  await good(send(b, { cmd: 'open', stake: 3 }))
})

test('Lobby: ist der Gastgeber weg, übernimmt der Nächste und spielt ohne ihn', async () => {
  const { send, join, good, look, clock } = setup()
  const [a, b, c] = [await join(A), await join(B), await join(C)]
  await good(send(a, { cmd: 'open', stake: 3 }))
  await good(send(b, { cmd: 'sit', seat: 1 }))
  await good(send(c, { cmd: 'sit', seat: 2 }))
  clock.now += OFFLINE_AFTER_MS
  await look(c)
  await look(b)
  assert.equal((await look(b)).table!.host, B)
  const r = await good(send(b, { cmd: 'start' }))
  assert.deepEqual(r.table!.round!.players.map(p => p.id), [B, C])
})

test('Runde: Sitzordnung im Uhrzeigersinn, erster Geber hat den Tisch geöffnet, niemand steigt mittendrin ein oder aus', async () => {
  const { playing, send, join } = setup()
  const { tokens, r } = await playing([A, B, C])
  assert.deepEqual(r.table!.round!.players.map(p => p.id), [A, B, C])
  assert.equal(r.table!.round!.dealer, A)
  assert.equal((await send(tokens[B], { cmd: 'leave' })).error, 'roundRunning')
  assert.equal((await send(await join(D), { cmd: 'sit', seat: 5 })).error, 'roundRunning')
  assert.equal((await send(tokens[A], { cmd: 'start' })).error, 'roundRunning')
  assert.equal((await send(tokens[A], { cmd: 'stake', stake: 6 })).error, 'roundRunning')
})

test('Geheimhaltung: Kein Spieler bekommt fremde Karten, Stapel oder Anmeldedaten geschickt', async () => {
  const { playing, look, act, store } = setup()
  const { tokens } = await playing([A, B, C])
  await act(tokens[A], { type: 'look', packet: 0 })
  for (let step = 0; step < 6; step++) {
    const round = [...store.tables.values()][0].state.round!
    for (const viewer of [A, B, C, null]) {
      const json = JSON.stringify(await look(viewer && tokens[viewer]))
      const own = round.players.find(p => p.id === viewer)?.hand ?? []
      const seen = viewer === round.dealer && round.packets ? round.packets.cards[round.packets.viewed!] : []
      const past = round.log.flatMap(e => (e.type === 'swapOne' ? [e.gave, e.took] : e.type === 'swapAll' ? [...e.gave, ...e.took] : []))
      const known = new Set<string>([...own, ...seen, ...round.middle, ...past])
      const hidden = [...round.deck, ...round.players.flatMap(p => p.hand), ...(round.packets?.cards.flat() ?? [])].filter(c => !known.has(c))
      if (round.phase !== 'handover' && round.phase !== 'finished') for (const c of hidden) assert.ok(!json.includes(`"${c}"`), `${viewer} sieht ${c}`)
      for (const secret of ['deck', 'recent', 'lastSeen', 'token', 'pin']) assert.ok(!json.includes(`"${secret}"`), secret)
    }
    const id = mover(await look(null))
    await act(tokens[id], round.phase === 'dealer' ? { type: 'keep' } : { type: 'swapOne', handIndex: 0, middleIndex: step % 3 })
  }
})

test('Züge: außer der Reihe, mit fremdem Token, veraltet oder doppelt geschickt', async () => {
  const { playing, act, send, look, good, join, store } = setup()
  const { tokens } = await playing([A, B, C])
  assert.equal((await act(tokens[B], { type: 'look', packet: 0 })).error, 'notYourTurn')
  assert.equal((await act(await join(D), { type: 'look', packet: 0 })).error, 'notSeated')
  await good(act(tokens[A], { type: 'look', packet: 0 }))
  await good(act(tokens[A], { type: 'keep' }))
  const before = (await look(tokens[B])).table!
  const where = { roundId: before.round!.id, seq: before.round!.log.at(-1)!.seq }
  const swap: CommandInput = { cmd: 'act', ...where, action: { type: 'swapOne', handIndex: 0, middleIndex: 0 } }
  const once = await good(send(tokens[B], swap, uuid(500)))
  const twice = await good(send(tokens[B], swap, uuid(500)))
  assert.equal(twice.table!.version, once.table!.version, 'derselbe Zug zählt nur einmal')
  assert.equal([...store.tables.values()][0].state.round!.log.filter(e => e.type === 'swapOne').length, 1)
  assert.equal((await send(tokens[B], swap, uuid(501))).error, 'outdated')
  assert.equal((await send(tokens[C], { ...swap, roundId: uuid(77) })).error, 'outdated')
})

test('Gleichzeitig: Zwei Server speichern nie übereinander', async () => {
  const { playing, store, make, look } = setup()
  const { tokens } = await playing([A, B])
  const t = (await store.openTable(true))!
  assert.equal(await store.saveTable(t), true)
  assert.equal(await store.saveTable(t), false, 'veraltete Version')
  // The same move with different ids on several instances at once: only one gets through.
  const { round } = (await look(tokens[A])).table!
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) =>
    make().command(tokens[A], true, { id: uuid(600 + i), cmd: 'act', roundId: round!.id, seq: round!.log.at(-1)!.seq, action: { type: 'look', packet: 0 } })))
  assert.equal(all.filter(r => !r.error).length, 1)
  assert.ok(all.every(r => !r.error || r.error === 'outdated' || r.error === 'busy'), JSON.stringify(all.map(r => r.error)))
})

test('Zeit: Nur die Uhr des Servers zählt, dreimal zu spät heißt abwesend, Zurückkommen geht', async () => {
  const { playing, look, clock, send, good } = setup()
  const { tokens } = await playing([A, B])
  const deadline = (await look(null)).table!.round!.deadline!
  assert.equal(deadline, clock.now + TURN_MS)
  clock.now = deadline + LATE_MS - 1
  assert.equal((await look(tokens[B])).table!.round!.phase, 'dealer', 'zu früh gemeldet')
  clock.now++
  assert.notEqual((await look(tokens[B])).table!.round!.phase, 'dealer', 'der Geber behält den ersten Kartenstapel')

  let r = await look(tokens[A])
  for (let i = 0; i < 60 && !r.table!.round!.players.some(p => p.away); i++) {
    clock.now = r.table!.dueAt!
    r = await look(tokens[A])
  }
  const gone = r.table!.round!.players.find(p => p.away)!.id
  while (mover(r) !== gone || r.table!.round!.phase === 'handover') {
    clock.now = r.table!.dueAt!
    r = await look(tokens[A])
  }
  assert.equal(r.table!.round!.deadline, clock.now + AWAY_TURN_MS)
  r = await good(send(tokens[gone], { cmd: 'back' }))
  assert.equal(r.table!.round!.players.find(p => p.id === gone)!.away, false)
  assert.equal(r.table!.round!.deadline, clock.now + TURN_MS)
})

test('Pause: Die Uhr steht, niemand zieht, danach geht es mit der Restzeit weiter; nur am Test-Tisch', async () => {
  const { playing, act, send, look, good, clock, join } = setup()
  const { tokens } = await playing([A, B])
  clock.now += 12_000
  assert.equal((await send(await join(D), { cmd: 'pause', on: true })).error, 'notSeated')
  let r = await good(send(tokens[B], { cmd: 'pause', on: true }))
  assert.deepEqual([r.table!.paused, r.table!.round!.deadline, r.table!.dueAt], [{ by: B, left: TURN_MS - 12_000 }, null, null])
  const { version } = r.table!
  clock.now += 10 * 60_000
  for (const t of Object.values(tokens)) await look(t)
  r = await look(tokens[A])
  assert.deepEqual([r.table!.version, r.table!.round!.phase], [version, 'dealer'], 'der Server zieht nicht')
  assert.equal((await act(tokens[A], { type: 'look', packet: 0 })).error, 'paused')
  assert.equal((await send(tokens[A], { cmd: 'back' })).error, 'paused')
  r = await good(send(tokens[A], { cmd: 'pause', on: false }))
  assert.deepEqual([r.table!.paused, r.table!.round!.deadline], [null, clock.now + TURN_MS - 12_000])
  await good(act(tokens[A], { type: 'look', packet: 0 }))

  const live = setup({ live: true, isTest: false })
  const game = await live.playing([A, B])
  assert.equal((await live.send(game.tokens[A], { cmd: 'pause', on: true })).error, 'badRequest')
})

test('Pause: Auch Bots und die Übersicht nach dem Blatt warten', async () => {
  const { send, join, good, look, clock } = setup()
  const a = await join(A)
  await good(send(a, { cmd: 'open', stake: 3 }))
  await good(send(a, { cmd: 'addBot' }))
  let r = await good(send(a, { cmd: 'start' }))
  const due = () => r.table!.dueAt!
  for (const phase of ['turn', 'handover'] as const) {
    for (let i = 0; i < 400; i++) {
      const g = r.table!.round!
      if (g.phase === phase && (phase === 'handover' || g.turn !== A)) break
      clock.now = due()
      r = await look(a)
    }
    const left = due() - clock.now
    await good(send(a, { cmd: 'pause', on: true }))
    clock.now += 60_000
    const before = (await look(a)).table!.version
    assert.equal((await look(a)).table!.version, before)
    r = await good(send(a, { cmd: 'pause', on: false }))
    assert.equal(due() - clock.now, left, phase)
  }
})

test('30 Minuten niemand da: Der Tisch wird geschlossen, die Runde zählt nicht', async () => {
  const { playing, look, clock, send, good, store } = setup()
  const { tokens } = await playing([A, B])
  clock.now += ABANDONED_AFTER_MS
  assert.equal((await look(tokens[A])).table, null)
  assert.equal([...store.tables.values()][0].state.round, null)
  await good(send(tokens[B], { cmd: 'open', stake: 3 }))
})

test('Bots: nur am Test-Tisch, weichen Menschen, ziehen nach ihrer Bedenkzeit', async () => {
  const { send, join, good, look, clock } = setup()
  const a = await join(A)
  await good(send(a, { cmd: 'open', stake: 3 }))
  for (let i = 0; i < 7; i++) await good(send(a, { cmd: 'addBot' }))
  assert.equal((await send(a, { cmd: 'addBot' })).error, 'tableFull')
  let r = await look(a)
  const bot = r.table!.seats[1].playerId
  await good(send(await join(bot), { cmd: 'sit', seat: 7 }))
  r = await look(a)
  assert.equal(r.table!.seats.length, 7)
  assert.equal(r.table!.seats.filter(s => s.playerId === bot).length, 1)
  assert.equal((await send(a, { cmd: 'removeBot', playerId: bot })).error, 'badRequest', 'nur Bots lassen sich wegschicken')
  const b = r.table!.seats[1].playerId
  await good(send(a, { cmd: 'removeBot', playerId: b }))
  r = await good(send(a, { cmd: 'start' }))
  assert.equal(r.table!.round!.players.length, 6)
  const live = setup({ live: true, isTest: false })
  const t = await live.join(A)
  await live.good(live.send(t, { cmd: 'open', stake: 3 }))
  assert.equal((await live.send(t, { cmd: 'addBot' })).error, 'badRequest')
  assert.equal(clock.now, 1_000_000)
})

test('Nach dem Blatt: weiter, sobald alle wollen, sonst nach der Pause', async () => {
  for (const wait of [false, true]) {
    const { playing, look, clock, send, good } = setup({ seed: 5 })
    const { tokens } = await playing([A, B, C])
    let r = await look(null)
    while (r.table!.round!.phase !== 'handover') {
      clock.now = r.table!.dueAt!
      for (const t of Object.values(tokens)) await good(send(t, { cmd: 'back' }))
      r = await look(null)
    }
    const hand = r.table!.round!.handNo
    r = await good(send(tokens[A], { cmd: 'ready' }))
    r = await good(send(tokens[B], { cmd: 'ready' }))
    assert.deepEqual([r.table!.round!.handNo, r.table!.ready], [hand, [A, B]])
    if (wait) {
      clock.now += HANDOVER_MS
      r = await look(null)
    } else r = await good(send(tokens[C], { cmd: 'ready' }))
    assert.deepEqual([r.table!.round!.handNo, r.table!.ready], [hand + 1, []])
  }
})

/** Lets the clock run until the round is over. */
async function playOut(s: ReturnType<typeof setup>) {
  let r = await s.look(null)
  for (let i = 0; i < 3000 && r.table?.running; i++) {
    s.clock.now = r.table.dueAt!
    for (const seat of r.table.seats) if (!seat.isBot) await s.store.touch(r.table.id, seat.playerId, s.clock.now)
    r = await s.look(null)
  }
  return r
}

test('Ganze Runden: Test-Tische kommen nie in die Statistik, echte genau einmal', async () => {
  const s = setup()
  await s.playing([A, B, C])
  const r = await playOut(s)
  assert.equal(r.table!.round!.phase, 'finished')
  assert.equal(r.table!.record!.players.filter(p => p.is_winner).length, 1)
  assert.equal(s.store.records.size, 0)

  const l = setup({ live: true, isTest: false })
  const { tokens } = await l.playing([A, B, C])
  const end = await playOut(l)
  await Promise.all([l.look(null), l.look(null), l.make().view(null, false)])
  assert.equal(l.store.records.size, 1)
  assert.deepEqual(l.store.records.get(end.table!.round!.id), end.table!.record)
  const firstOut = end.table!.record!.players.find(p => p.was_first_eliminated)!.player_id
  const next = await l.good(l.send(tokens[end.table!.host], { cmd: 'start' }))
  assert.equal(next.table!.round!.dealer, firstOut, 'wer als Erster raus war, gibt')
  assert.equal(next.table!.roundNo, 2)
})

test('Echte Runde lässt sich nicht speichern: Sie bleibt liegen, bis es klappt', async () => {
  const l = setup({ live: true, isTest: false })
  const { tokens } = await l.playing([A, B])
  const { recordRound } = l.store
  const { error } = console
  console.error = () => {}
  l.store.recordRound = async () => { throw new Error('Datenbank weg') }
  const end = await playOut(l)
  assert.equal((await l.send(tokens[end.table!.host], { cmd: 'start' })).error, 'notSaved')
  assert.equal((await l.send(tokens[A], { cmd: 'close' })).error, 'notSaved')
  console.error = error
  l.store.recordRound = recordRound
  await l.good(l.send(tokens[end.table!.host], { cmd: 'start' }))
  assert.equal(l.store.records.size, 1)
})

test('Signal: Jede Änderung wird gemeldet, nur mit Tisch und Nummer, reines Nachsehen nicht', async () => {
  const { playing, act, look, signals, clock, good } = setup()
  const { tokens, r } = await playing([A, B])
  assert.deepEqual(signals.at(-1), { table: r.table!.id, version: r.table!.version })
  const n = signals.length
  await look(tokens[A])
  await act(tokens[B], { type: 'look', packet: 0 }) // refused
  assert.equal(signals.length, n)
  await good(act(tokens[A], { type: 'look', packet: 0 }))
  clock.now += TURN_MS + LATE_MS
  await look(null) // carries out the timeout
  assert.equal(signals.length, n + 2)
  for (const s of signals) assert.deepEqual(Object.keys(s), ['table', 'version'])
})

test('Chat: nur wer am Tisch sitzt, lesbar nur angemeldet, mit Mengenbegrenzung, weg mit dem Tisch', async () => {
  const { go, playing, join, look, send, good, signals, clock } = setup()
  const { tokens, r } = await playing([A, B])
  const hello = { kind: 'text', body: 'Servus' } as const
  assert.equal(await go.chat(null, true, hello), 'login')
  assert.equal(await go.chat(await join(D), true, hello), 'notSeated')
  assert.equal(await go.chat(tokens[A], false, hello), 'notLive')
  assert.equal(await go.chat(tokens[A], true, hello), null)
  assert.deepEqual(signals.at(-1), { table: r.table!.id, chat: 1 }, 'der Text selbst geht nicht über den offenen Kanal')
  assert.equal(await go.chat(tokens[B], true, { kind: 'emoji', body: '🔥' }), null)
  assert.deepEqual((await look(tokens[B])).messages!.map(m => [m.id, m.playerId, m.body]), [[1, A, 'Servus'], [2, B, '🔥']])
  assert.deepEqual((await go.view(tokens[B], true, 1)).messages!.map(m => m.id), [2])
  assert.deepEqual((await look(null)).messages, [])
  for (let i = 1; i < CHAT_LIMIT; i++) assert.equal(await go.chat(tokens[A], true, hello), null)
  assert.equal(await go.chat(tokens[A], true, hello), 'tooFast')
  assert.equal(await go.chat(tokens[B], true, hello), null, 'gilt für jeden einzeln')
  clock.now += CHAT_WINDOW_MS
  assert.equal(await go.chat(tokens[A], true, hello), null)
  await good(send(tokens[A], { cmd: 'close' }))
  await good(send(tokens[A], { cmd: 'open', stake: 3 }))
  assert.deepEqual((await look(tokens[A])).messages, [])
})

test('Chat: Text wird bereinigt, Emojis nur aus der Leiste', () => {
  assert.deepEqual(parseMessage({ kind: 'text', body: '  Hallo\n\u0000du\u202E ' }), { kind: 'text', body: 'Hallo du' })
  assert.deepEqual(parseMessage({ kind: 'text', body: '<b>x</b>' }), { kind: 'text', body: '<b>x</b>' }, 'die App zeigt es als reinen Text')
  assert.equal(parseMessage({ kind: 'text', body: '🍻'.repeat(200) })!.body.length, 400)
  for (const bad of [{ kind: 'text', body: 'x'.repeat(201) }, { kind: 'text', body: ' \n ' }, { kind: 'text' }, { kind: 'emoji', body: '💩' }, { kind: 'bild', body: 'x' }]) assert.equal(parseMessage(bad), null)
})

test('Eingaben: Nur bekannte Befehle mit gültigen Werten kommen durch', () => {
  const id = uuid(1)
  for (const bad of [
    null, 'x', [], {}, { id, cmd: 'gewinnen' }, { cmd: 'start' }, { id: '1', cmd: 'start' }, { id, cmd: 'open' }, { id, cmd: 'open', stake: 0 },
    { id, cmd: 'open', stake: 1.5 }, { id, cmd: 'open', stake: 1e9 }, { id, cmd: 'sit', seat: 8 }, { id, cmd: 'sit', seat: '1' }, { id, cmd: 'level', level: 'schwer' }, { id, cmd: 'pause' },
    { id, cmd: 'act', roundId: id, seq: 1 }, { id, cmd: 'act', roundId: id, seq: 1, action: { type: 'swapOne', handIndex: 3, middleIndex: 0 } },
    { id, cmd: 'act', roundId: id, seq: 1, action: { type: 'look', packet: 2 } }, { id, cmd: 'act', roundId: 'x', seq: 1, action: { type: 'knock' } },
  ]) assert.equal(parseCommand(bad), null, JSON.stringify(bad))
  assert.deepEqual(parseCommand({ id, cmd: 'act', roundId: id, seq: 4, action: { type: 'knock', extra: 1 }, player: A }), { id, cmd: 'act', roundId: id, seq: 4, action: { type: 'knock' } })
  assert.ok(serverText('outdated') && serverText('notYourTurn'))
})
