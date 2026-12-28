// Schnauz Go rules (docs/schnauz-go-prompt.md, section 3) — run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DECK, scoreHand, scoreLabel, type Card } from '../lib/go/cards.ts'
import {
  activePlayers, applyAction, applyTimeout, createRound, legalActions, markPresent, startNextHand,
  type Ctx, type GoAction, type GoError, type RoundState, type StepResult,
} from '../lib/go/engine.ts'
import { layoutGo } from '../lib/go/table-layout.ts'
import { cryptoRandomInt, seededRandomInt, shuffle } from '../lib/go/random.ts'
import { AWAY_TURN_MS, TURN_MS } from '../lib/go/rules.ts'
import { SCENARIOS, rigRound, type Rig } from '../lib/go/scenarios.ts'
import { toRoundRecord } from '../lib/go/record.ts'
import { resultText, resultTitle } from '../lib/go/text.ts'

const ctx = (now = 1000, seed = 1): Ctx => ({ now, random: seededRandomInt(seed) })
const ok = (r: StepResult): RoundState => {
  assert.ok(r.ok, r.ok ? '' : `abgelehnt: ${r.error}`)
  return r.state
}
const act = (s: RoundState, id: string, a: GoAction, c = ctx()) => ok(applyAction(s, id, a, c))
const rejects = (s: RoundState, id: string, a: GoAction, error: GoError) => {
  const before = JSON.stringify(s)
  assert.deepEqual(applyAction(s, id, a, ctx()), { ok: false, error })
  assert.equal(JSON.stringify(s), before, 'ein abgelehnter Zug ändert nichts')
}
const lives = (s: RoundState) => Object.fromEntries(s.players.map(p => [p.id, p.out ? 'raus' : p.lives]))
const types = (s: RoundState) => s.log.map(e => e.type)
const rig = (r: Partial<Rig> = {}) => rigRound({ playerIds: ['a', 'b', 'c'], dealerId: 'c', turn: 'a', ...r }, ctx())

/** Somebody knocked, only `a` still has a move: lets a hand end with exactly these cards. */
function showdown(hands: Record<string, Card[]>, more: Partial<Rig> = {}) {
  const ids = Object.keys(hands)
  const s = rig({
    playerIds: ids, dealerId: ids[ids.length - 1], hands, turn: 'a', knockedBy: 'b',
    turns: Object.fromEntries(ids.map(id => [id, 1])), ...more,
  })
  return act(s, 'a', { type: 'stay' })
}

// ---------- 3.1 Cards and values ----------

test('Karten: 32 verschiedene', () => {
  assert.equal(new Set(DECK).size, 32)
})

const VALUES: [string, Card[], number, string][] = [
  ['Feuer: drei Asse', ['EA', 'GA', 'SA'], 32, 'Feuer'],
  ['Schnauz: Ass, König, Zehn', ['HA', 'HK', 'H10'], 31, 'Schnauz'],
  ['Schnauz: Ass, Unter, Ober', ['SA', 'SU', 'SO'], 31, 'Schnauz'],
  ['Drei Gleiche: Unter', ['EU', 'GU', 'HU'], 30.5, '30,5'],
  ['Drei Gleiche: Siebener', ['E7', 'G7', 'H7'], 30.5, '30,5'],
  ['Kleine Straße', ['G9', 'G7', 'G8'], 28.5, '28,5'],
  ['7-8-9 gemischt ist keine Straße', ['G7', 'G8', 'E9'], 15, '15'],
  ['8-9-10 ist keine Straße', ['G8', 'G9', 'G10'], 27, '27'],
  ['Höchste Farbsumme', ['EA', 'E9', 'HK'], 20, '20'],
  ['Drei Farben: höchste Karte', ['EA', 'G9', 'HK'], 11, '11'],
  ['Ass und zwei Zehner in zwei Farben ist kein Schnauz', ['EA', 'EK', 'GO'], 21, '21'],
]
for (const [name, cards, points, label] of VALUES) {
  test(`Kartenwert – ${name}`, () => {
    for (const order of [[0, 1, 2], [2, 0, 1], [1, 2, 0]]) {
      const s = scoreHand(order.map(i => cards[i]))
      assert.equal(s.points, points)
      assert.equal(scoreLabel(s), label)
    }
  })
}

// ---------- 3.2 Lives ----------

test('Leben: Start mit 3, beim vierten Verlust raus', () => {
  const low = { a: ['E7', 'G8', 'H9'], b: ['EK', 'EO', 'EU'], c: ['GK', 'GO', 'GU'] } as Record<string, Card[]>
  assert.deepEqual(lives(createRound({ id: 'x', playerIds: ['a', 'b'], dealerId: 'a', stake: 3 }, ctx())), { a: 3, b: 3 })
  assert.equal(lives(showdown(low)).a, 2)
  assert.equal(lives(showdown(low, { lives: { a: 1 } })).a, 0) // schwimmt
  const s = showdown(low, { lives: { a: 0 } })
  assert.equal(lives(s).a, 'raus')
  assert.equal(s.firstOut, 'a')
})

test('Raus ist raus: keine Karten, kein Zug mehr', () => {
  const s = ok(startNextHand(showdown({ a: ['E7', 'G8', 'H9'], b: ['EK', 'EO', 'EU'], c: ['GK', 'GO', 'GU'] }, { lives: { a: 0 } }), ctx()))
  assert.deepEqual(s.players[0].hand, [])
  assert.deepEqual(legalActions(s, 'a'), [])
  rejects(s, 'a', { type: 'shove' }, 'unknownPlayer')
})

test('Sieger ist der letzte Verbliebene', () => {
  const s = showdown({ a: ['EK', 'EO', 'EU'], b: ['E7', 'G8', 'H9'] }, { lives: { b: 0 } })
  assert.equal(s.phase, 'finished')
  assert.equal(s.winner, 'a')
  assert.equal(types(s).at(-1), 'roundEnd')
})

// ---------- 3.3 Dealing ----------

test('Austeilen: jeder 3 Karten, Geber zwei Kartenstapel, Mitte noch leer', () => {
  const s = createRound({ id: 'x', playerIds: ['a', 'b', 'c'], dealerId: 'b', stake: 3 }, ctx())
  assert.deepEqual(s.players.map(p => p.hand.length), [3, 0, 3])
  assert.deepEqual(s.packets!.cards.map(p => p.length), [3, 3])
  assert.equal(s.middle.length, 0)
  assert.deepEqual(legalActions(s, 'b'), ['look'])
  assert.deepEqual(legalActions(s, 'a'), [])
})

const PACKETS: [Card[], Card[]] = [['E7', 'E8', 'G9'], ['S7', 'S8', 'H9']]
const HANDS = { a: ['EK', 'G7', 'S9'], b: ['EO', 'H7', 'S10'] } as Record<string, Card[]>

for (const packet of [0, 1] as const) {
  test(`Geber schaut Kartenstapel ${packet + 1} an und behält ihn: der andere kommt in die Mitte`, () => {
    let s = act(rig({ packets: PACKETS, hands: HANDS }), 'c', { type: 'look', packet })
    assert.deepEqual(legalActions(s, 'c'), ['keep', 'lay'])
    s = act(s, 'c', { type: 'keep' })
    assert.deepEqual(s.players[2].hand, PACKETS[packet])
    assert.deepEqual(s.middle, PACKETS[1 - packet])
  })
  test(`Geber legt Kartenstapel ${packet + 1} in die Mitte: der ungesehene ist seine Hand`, () => {
    const s = act(act(rig({ packets: PACKETS, hands: HANDS }), 'c', { type: 'look', packet }), 'c', { type: 'lay' })
    assert.deepEqual(s.middle, PACKETS[packet])
    assert.deepEqual(s.players[2].hand, PACKETS[1 - packet])
  })
}

test('Geber: erst ansehen, nur ein Kartenstapel, kein Zurück', () => {
  const s = rig({ packets: PACKETS, hands: HANDS })
  rejects(s, 'c', { type: 'keep' }, 'lookFirst')
  rejects(s, 'a', { type: 'look', packet: 0 }, 'notYourTurn')
  const looked = act(s, 'c', { type: 'look', packet: 0 })
  rejects(looked, 'c', { type: 'look', packet: 1 }, 'alreadyLooked')
  rejects(act(looked, 'c', { type: 'lay' }), 'c', { type: 'keep' }, 'wrongPhase')
})

test('Links vom Geber beginnt; Ausgeschiedene werden übersprungen', () => {
  const start = (r: Partial<Rig>) => act(act(rig({ packets: PACKETS, hands: HANDS, ...r }), 'c', { type: 'look', packet: 0 }), 'c', { type: 'keep' })
  assert.equal(start({}).turn, 'a')
  assert.equal(start({ hands: { b: HANDS.b }, out: ['a'] }).turn, 'b')
})

test('Der Geber wandert im Uhrzeigersinn zum nächsten aktiven Spieler', () => {
  const low = { a: ['E7', 'G8', 'H9'], b: ['EK', 'EO', 'EU'], c: ['GK', 'GO', 'GU'] } as Record<string, Card[]>
  assert.equal(ok(startNextHand(showdown(low), ctx())).dealer, 'a') // c dealt
  assert.equal(ok(startNextHand(showdown(low, { lives: { a: 0 } }), ctx())).dealer, 'b') // a went out
})

// ---------- 3.4 The turn ----------

test('Eine Karte tauschen', () => {
  const s = act(rig({ hands: { a: ['E7', 'G8', 'H9'] }, middle: ['S7', 'S8', 'HK'] }), 'a', { type: 'swapOne', handIndex: 1, middleIndex: 2 })
  assert.deepEqual(s.players[0].hand, ['E7', 'HK', 'H9'])
  assert.deepEqual(s.middle, ['S7', 'S8', 'G8'])
  assert.equal(s.turn, 'b')
})

test('Alle drei tauschen', () => {
  const s = act(rig({ hands: { a: ['E7', 'G8', 'H9'] }, middle: ['S7', 'S8', 'HK'] }), 'a', { type: 'swapAll' })
  assert.deepEqual(s.players[0].hand, ['S7', 'S8', 'HK'])
  assert.deepEqual(s.middle, ['E7', 'G8', 'H9'])
})

test('Ungültige Kartenwahl und Zug außer der Reihe werden abgelehnt', () => {
  rejects(rig(), 'a', { type: 'swapOne', handIndex: 3, middleIndex: 0 }, 'badCard')
  rejects(rig(), 'a', { type: 'swapOne', handIndex: '0' as unknown as number, middleIndex: 0 }, 'badCard')
  rejects(rig(), 'b', { type: 'swapAll' }, 'notYourTurn')
  rejects(rig(), 'x', { type: 'swapAll' }, 'unknownPlayer')
})

test('Schieben: nur einmal pro Blatt, im nächsten Blatt wieder', () => {
  const s = act(rig(), 'a', { type: 'shove' })
  assert.equal(s.turn, 'b')
  rejects(rig({ shoves: { a: 1 }, turns: { a: 1 } }), 'a', { type: 'shove' }, 'shoveUsed')
  const next = ok(startNextHand(showdown({ a: ['E7', 'G8', 'H9'], b: ['EK', 'EO', 'EU'] }, { shoves: { a: 1, b: 1 } }), ctx()))
  assert.deepEqual(next.players.map(p => p.shoves), [0, 0])
})

test('Alle schieben nacheinander: neue Mitte, Schieben bleibt verbraucht, alte Karten sind weg', () => {
  let s = rig({ middle: ['E7', 'S8', 'G9'], deckTop: ['H7', 'H8', 'SK'] })
  for (const id of ['a', 'b']) s = act(s, id, { type: 'shove' })
  assert.deepEqual(s.middle, ['E7', 'S8', 'G9'])
  s = act(s, 'c', { type: 'shove' })
  assert.deepEqual(s.middle, ['H7', 'H8', 'SK'])
  assert.deepEqual(s.discard, ['E7', 'S8', 'G9'])
  assert.equal(s.turn, 'a')
  rejects(s, 'a', { type: 'shove' }, 'shoveUsed')
})

test('Ein Tausch dazwischen: keine neue Mitte', () => {
  let s = rig({ hands: { a: ['E7', 'G8', 'H9'], b: ['EK', 'G7', 'S9'], c: ['EO', 'H7', 'S10'] }, middle: ['E8', 'S8', 'G9'] })
  s = act(s, 'a', { type: 'shove' })
  s = act(s, 'b', { type: 'swapOne', handIndex: 0, middleIndex: 0 })
  s = act(s, 'c', { type: 'shove' })
  assert.ok(!types(s).includes('newMiddle'))
})

test('Zu acht reicht der Stapel für die neue Mitte', () => {
  const ids = [...'abcdefgh']
  let s = rig({ playerIds: ids, dealerId: 'h' })
  for (const id of ids) s = act(s, id, { type: 'shove' })
  assert.equal(s.middle.length, 3)
  assert.equal(s.deck.length, 2)
  assert.throws(() => createRound({ id: 'x', playerIds: [...'abcdefghi'], dealerId: 'a', stake: 3 }, ctx()))
})

test('Klopfen erst ab dem zweiten Umlauf und nur einmal', () => {
  rejects(rig(), 'a', { type: 'knock' }, 'knockTooEarly')
  const s = act(rig({ turns: { a: 1, b: 1, c: 1 } }), 'a', { type: 'knock' })
  assert.equal(s.turn, 'b')
  rejects(s, 'b', { type: 'knock' }, 'alreadyKnocked')
})

test('Nach dem Klopfen: jeder andere genau ein Zug; Behalten geht immer, Schieben nicht', () => {
  let s = act(rig({ turns: { a: 1, b: 1, c: 1 }, shoves: { b: 1 } }), 'a', { type: 'knock' })
  rejects(s, 'b', { type: 'shove' }, 'shoveAfterKnock')
  assert.deepEqual(legalActions(s, 'b'), ['swapOne', 'swapAll', 'stay'])
  s = act(s, 'b', { type: 'stay' })
  assert.equal(s.phase, 'turn')
  s = act(s, 'c', { type: 'stay' })
  assert.equal(s.phase, 'handover')
  assert.equal(s.result!.reason, 'knock')
  rejects(rig(), 'a', { type: 'stay' }, 'stayOnlyAfterKnock')
})

// ---------- 3.5 End of a hand ----------

test('Aufdecken: der Letzte verliert, auch wenn er selbst geklopft hat', () => {
  assert.deepEqual(lives(showdown({ a: ['EK', 'EO', 'E7'], b: ['G7', 'H8', 'S9'], c: ['GK', 'GO', 'G8'] })), { a: 3, b: 2, c: 3 })
})

test('Aufdecken bei Gleichstand: alle Letzten verlieren', () => {
  const s = showdown({ a: ['EK', 'EO', 'G7'], b: ['GK', 'GO', 'E7'], c: ['HK', 'HO', 'H7'] })
  assert.deepEqual(s.result!.losers, ['a', 'b'])
  assert.deepEqual(lives(s), { a: 2, b: 2, c: 3 })
})

test('Schnauz durch Tausch: sofort Schluss, nur die Letzten verlieren', () => {
  const s = act(rig({
    hands: { a: ['EA', 'E10', 'G7'], b: ['GK', 'GO', 'E7'], c: ['HK', 'HO', 'S7'] }, middle: ['EK', 'H8', 'S9'],
  }), 'a', { type: 'swapOne', handIndex: 2, middleIndex: 0 })
  assert.equal(s.result!.reason, 'schnauz')
  assert.deepEqual(s.result!.by, ['a'])
  assert.deepEqual(lives(s), { a: 3, b: 2, c: 2 })
})

test('Feuer durch Tausch: alle anderen verlieren ein Leben und es wird gezählt', () => {
  const s = act(rig({ hands: { a: ['EA', 'GA', 'S7'] }, middle: ['HA', 'E8', 'G9'] }), 'a', { type: 'swapOne', handIndex: 2, middleIndex: 0 })
  assert.equal(s.result!.reason, 'feuer')
  assert.deepEqual(lives(s), { a: 3, b: 2, c: 2 })
  assert.deepEqual(s.fires.map(f => f.playerId), ['a'])
})

test('Schnauz im letzten Zug nach dem Klopfen beendet das Blatt sofort', () => {
  const s = act(rig({
    knockedBy: 'c', turns: { a: 1, b: 1, c: 2 }, hands: { a: ['EA', 'E10', 'G7'] }, middle: ['EK', 'H8', 'S9'],
  }), 'a', { type: 'swapOne', handIndex: 2, middleIndex: 0 })
  assert.equal(s.result!.reason, 'schnauz')
  assert.equal(s.players[1].turns, 1, 'b kommt nicht mehr dran')
})

test('Schnauz und Feuer in der Mitte darf man ganz nehmen, dann ist sofort Schluss', () => {
  assert.equal(act(rig({ middle: ['HA', 'HK', 'HO'] }), 'a', { type: 'swapAll' }).result!.reason, 'schnauz')
  assert.equal(act(rig({ middle: ['HA', 'EA', 'SA'] }), 'a', { type: 'swapAll' }).result!.reason, 'feuer')
})

const choose = (s: RoundState) => act(act(s, 'c', { type: 'look', packet: 0 }), 'c', { type: 'keep' })

test('Schnauz beim Austeilen: Ende, sobald der Geber gewählt hat', () => {
  const start = rig({ packets: PACKETS, hands: { a: ['HA', 'HK', 'HO'], b: ['GK', 'GO', 'E9'] } })
  assert.equal(start.phase, 'dealer')
  const s = choose(start)
  assert.equal(s.result!.reason, 'schnauz')
  assert.deepEqual(lives(s), { a: 3, b: 3, c: 2 })
})

test('Feuer beim Austeilen geht vor Schnauz', () => {
  const s = choose(rig({ packets: PACKETS, hands: { a: ['HA', 'HK', 'HO'], b: ['GA', 'SA', 'EA'] } }))
  assert.equal(s.result!.reason, 'feuer')
  assert.deepEqual(lives(s), { a: 2, b: 3, c: 2 })
})

test('Würden alle ausscheiden: niemand verliert, gleicher Geber gibt neu', () => {
  const s = showdown({ a: ['EK', 'EO', 'G7'], b: ['GK', 'GO', 'E7'] }, { lives: { a: 0, b: 0 } })
  assert.equal(s.result!.replay, true)
  assert.deepEqual(s.result!.losers, [])
  assert.deepEqual(lives(s), { a: 0, b: 0 })
  assert.equal(s.firstOut, null)
  assert.equal(ok(startNextHand(s, ctx())).dealer, s.dealer)
})

test('Gleichstand, aber nur einer schwimmt: der andere gewinnt', () => {
  const s = showdown({ a: ['EK', 'EO', 'G7'], b: ['GK', 'GO', 'E7'] }, { lives: { a: 0, b: 1 } })
  assert.equal(s.winner, 'b')
})

test('Feuer gegen lauter Schwimmende: Feuer gewinnt die Runde', () => {
  const s = act(rig({ lives: { b: 0, c: 0 }, hands: { a: ['EA', 'GA', 'S7'] }, middle: ['HA', 'E8', 'G9'] }), 'a', { type: 'swapOne', handIndex: 2, middleIndex: 0 })
  assert.equal(s.winner, 'a')
})

test('Zwei gleichzeitig als Erste raus: es zählt, wer nach dem Geber zuerst sitzt', () => {
  const hands = { a: ['EA', 'EK', 'E7'], b: ['GK', 'GO', 'E8'], c: ['HK', 'HO', 'G7'], d: ['SK', 'SO', 'S8'] } as Record<string, Card[]>
  assert.equal(showdown(hands, { lives: { b: 0, c: 0 }, dealerId: 'd' }).firstOut, 'b')
  assert.equal(showdown(hands, { lives: { b: 0, c: 0 }, dealerId: 'b' }).firstOut, 'c')
  assert.deepEqual(showdown(hands, { lives: { b: 0, c: 0 } }).reachedFinal, ['a', 'd'])
})

// ---------- 5.3 Time ----------

test('Zeit abgelaufen: schieben, sonst klopfen, nach dem Klopfen behalten', () => {
  const late = (s: RoundState) => ok(applyTimeout(s, ctx(s.deadline!)))
  assert.deepEqual(applyTimeout(rig(), ctx(1000)), { ok: false, error: 'tooEarly' })
  assert.equal(types(late(rig())).at(-1), 'shove')
  assert.equal(types(late(rig({ shoves: { a: 1 }, turns: { a: 1 } }))).at(-1), 'knock')
  assert.equal(types(late(rig({ knockedBy: 'c', turns: { a: 1, b: 1, c: 2 } }))).at(-1), 'stay')
})

test('Zeit abgelaufen beim Geber: erster Kartenstapel, der angesehene wird behalten', () => {
  const s = rig({ packets: PACKETS, hands: HANDS })
  assert.deepEqual(ok(applyTimeout(s, ctx(s.deadline!))).players[2].hand, PACKETS[0])
  const looked = act(s, 'c', { type: 'look', packet: 1 })
  assert.deepEqual(ok(applyTimeout(looked, ctx(looked.deadline!))).players[2].hand, PACKETS[1])
})

test('Dreimal in Folge zu langsam: abwesend mit kurzer Frist; ein eigener Zug hebt das auf', () => {
  const s = rig({ turns: { a: 1, b: 1, c: 1 }, playerIds: ['a', 'b'], dealerId: 'b' })
  s.players[0].missed = 2
  let t = ok(applyTimeout(s, ctx(s.deadline!)))
  assert.equal(t.players[0].away, true)
  t = act(t, 'b', { type: 'shove' }, ctx(50_000))
  assert.equal(t.turn, 'a')
  assert.equal(t.deadline, 50_000 + AWAY_TURN_MS)
  const back = markPresent(t, 'a', ctx(51_000))
  assert.equal(back.players[0].away, false)
  assert.equal(back.deadline, 51_000 + TURN_MS)
  assert.equal(act(t, 'a', { type: 'swapAll' }).players[0].away, false)
})

// ---------- Record ----------

test('Rundenergebnis: dieselben Felder wie eine Runde am Tisch', () => {
  const hands = { a: ['EA', 'EK', 'E7'], b: ['GK', 'GO', 'E8'], c: ['HK', 'HO', 'G7'] } as Record<string, Card[]>
  const s = showdown(hands, { lives: { b: 0, c: 0 }, stake: 6, id: 'runde-1' })
  const r = toRoundRecord(s)
  assert.deepEqual(r.round, {
    go_round_id: 'runde-1', stake: 6, player_count: 3, winner_id: 'a', status: 'completed',
    started_at: new Date(1000).toISOString(), ended_at: new Date(1000).toISOString(),
  })
  // Columns written by hooks/useSession.ts (startRound, eliminatePlayer, endRound)
  assert.deepEqual(Object.keys(r.players[0]).sort(), [
    'balance_change', 'is_active', 'is_winner', 'player_id', 'reached_final', 'revives_given', 'was_first_eliminated', 'was_revived',
  ])
  assert.deepEqual(r.players.map(p => p.balance_change), [12, -6, -6])
  assert.deepEqual(r.players.map(p => p.was_first_eliminated), [false, true, false])
  assert.deepEqual(r.players.map(p => p.reached_final), [true, false, false])
  assert.throws(() => toRoundRecord(rig()))
})

// ---------- Randomness, scenarios ----------

test('Mischen: vollständig, wiederholbar mit Startwert, Zufall im Bereich', () => {
  assert.deepEqual([...shuffle(DECK, cryptoRandomInt)].sort(), [...DECK].sort())
  assert.deepEqual(shuffle(DECK, seededRandomInt(7)), shuffle(DECK, seededRandomInt(7)))
  const seen = new Set(Array.from({ length: 500 }, () => cryptoRandomInt(6)))
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4, 5])
})

test('Mischen: jede Karte landet etwa gleich oft auf jedem Platz', () => {
  const random = seededRandomInt(3)
  const n = 32_000
  const hits = new Array(32).fill(0)
  for (let i = 0; i < n; i++) hits[shuffle(DECK, random).indexOf('EA')]++
  for (const h of hits) assert.ok(Math.abs(h - n / 32) < 160, `${h}`)
})

test('Austeilen mit echtem Zufall: jede Karte gleich oft auf jedem Platz, kein Blatt hängt vom vorigen ab', () => {
  const n = 20_000
  const index = new Map(DECK.map((c, i) => [c, i]))
  const place = new Float64Array(32 * 32) // card × place in the deck
  const follow = new Float64Array(32 * 32) // top card × top card of the shuffle before
  let before = 0
  for (let k = 0; k < n; k++) {
    const deck = shuffle(DECK, cryptoRandomInt)
    deck.forEach((c, i) => place[index.get(c)! * 32 + i]++)
    const top = index.get(deck[0])!
    follow[before * 32 + top]++
    before = top
  }
  const chi2 = (hits: Float64Array, expected: number) => hits.reduce((sum, h) => sum + (h - expected) ** 2 / expected, 0)
  // 961 (992) degrees of freedom, standard deviation about 44: a fair shuffle fails less than once in a million runs.
  assert.ok(chi2(place, n / 32) < 1200, `Plätze: ${chi2(place, n / 32)}`)
  assert.ok(chi2(follow, n / 1024) < 1250, `Folge: ${chi2(follow, n / 1024)}`)
})

test('Tischplan: Karten in der Mitte liegen frei zwischen den Spielern', () => {
  for (const [w, h] of [[344, 268], [374, 360], [374, 428], [414, 480], [560, 560], [560, 760]]) {
    for (let n = 2; n <= 8; n++) {
      const l = layoutGo(w, h, n, 724 / 420)
      const { x, y, cardW } = l.middle
      const where = `${w}×${h}, ${n} Spieler`
      const half = { x: cardW * 1.58, y: (cardW * 724) / 420 / 2 }
      assert.equal(l.seats.length, n)
      assert.ok(cardW >= 60 && x - half.x >= 0 && x + half.x <= w && y + half.y <= h, `${where}: Karte ${cardW}`)
      const low = l.avatar / 2 + 34 - l.overlap
      const others = l.seats.slice(1)
      for (const [i, s] of others.entries()) {
        assert.ok(s.x > 0 && s.x < w && s.y - l.avatar / 2 >= 8, `${where}: Platz außerhalb`)
        assert.ok(s.y + low <= y - half.y + 1, `${where}: Karten verdecken einen Spieler`)
        for (const o of others.slice(i + 1)) {
          assert.ok(Math.abs(s.x - o.x) >= Math.max(l.avatar, l.plateW) - 6 || Math.abs(s.y - o.y) >= l.avatar / 2 + low - 8, `${where}: zwei Spieler übereinander`)
        }
      }
    }
  }
})

test('Testsituationen: vollständiges Deck und das angekündigte Ergebnis', () => {
  const build = (id: string) => {
    const sc = SCENARIOS.find(x => x.id === id)!
    return sc.build([...'abcdefgh'].slice(0, sc.players), ctx(), 'x', 3)
  }
  for (const sc of SCENARIOS) {
    const s = build(sc.id)
    const cards = [...s.players.flatMap(p => p.hand), ...s.middle, ...s.deck, ...s.discard, ...(s.packets?.cards.flat() ?? [])]
    assert.equal(cards.length, 32, sc.id)
    assert.equal(new Set(cards).size, 32, sc.id)
  }
  const dealt = (id: string) => act(act(build(id), 'd', { type: 'look', packet: 0 }), 'd', { type: 'keep' }).result!
  assert.deepEqual([dealt('feuer-geben').reason, dealt('feuer-geben').by], ['feuer', ['a']])
  assert.deepEqual([dealt('schnauz-geben').reason, dealt('schnauz-geben').by], ['schnauz', ['b']])
  const swap: GoAction = { type: 'swapOne', handIndex: 2, middleIndex: 0 }
  assert.equal(act(build('feuer-tausch'), 'a', swap).result!.reason, 'feuer')
  assert.equal(act(build('schnauz-tausch'), 'a', swap).result!.reason, 'schnauz')
  assert.deepEqual(act(build('gleichstand'), 'a', { type: 'stay' }).result!.losers, ['a', 'b'])
  assert.equal(act(build('alle-raus'), 'a', { type: 'stay' }).result!.replay, true)
  const two = act(build('zwei-erste-raus'), 'a', { type: 'stay' })
  assert.deepEqual([two.result!.out, two.firstOut], [['b', 'c'], 'b'])
  assert.ok(types(act(build('alle-schieben'), 'a', { type: 'shove' })).includes('newMiddle'))
  assert.equal(activePlayers(build('finale')).length, 2)
})

// ---------- Wording ----------

test('Texte zum Blattende: „du“ in allen Fällen', () => {
  const name = (id: string) => ({ a: 'Tom', b: 'Domi', c: 'Kev' })[id]!
  const base = { hands: {}, scores: {}, losers: ['b'], out: [], replay: false }
  const title = (reason: 'knock' | 'schnauz' | 'feuer', by: string[]) => resultTitle({ ...base, reason, by }, 'a', name)
  assert.equal(title('knock', ['a']), '✊ Du hast geklopft')
  assert.equal(title('knock', ['b']), '✊ Domi hat geklopft')
  assert.equal(title('feuer', ['a']), '🔥 Feuer von dir!')
  assert.equal(title('schnauz', ['a', 'b']), '⭐ Schnauz von dir und Domi!')
  const text = (losers: string[], out: string[] = []) => resultText({ ...base, reason: 'knock', by: ['b'], losers, out }, 'a', name)
  assert.equal(text(['a']), 'Du verlierst ein Leben.')
  assert.equal(text(['b']), 'Domi verliert ein Leben.')
  assert.equal(text(['a', 'b']), '2 Spieler verlieren ein Leben.')
  assert.equal(text(['a'], ['a']), 'Du bist raus.')
  assert.equal(text(['b', 'a'], ['b', 'a']), 'Du und Domi seid raus.')
  assert.equal(text(['b', 'c'], ['b', 'c']), 'Domi und Kev sind raus.')
})
