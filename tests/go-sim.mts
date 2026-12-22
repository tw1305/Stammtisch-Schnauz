// Schnauz Go: complete bot rounds, checking the invariants after every move.
// Used by the go-sim-*.test.mts files (split up so that they run in parallel).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Card } from '../lib/go/cards.ts'
import { applyAction, applyTimeout, createRound, legalActions, startNextHand, toMove, type RoundState } from '../lib/go/engine.ts'
import { botMove, type BotLevel } from '../lib/go/bots.ts'
import { seededRandomInt } from '../lib/go/random.ts'
import { toRoundRecord } from '../lib/go/record.ts'
import { viewFor } from '../lib/go/view.ts'

const ROUNDS = 1000
const cardsIn = (json: string) => new Set([...json.matchAll(/"([EGHS](?:7|8|9|10|U|O|K|A))"/g)].map(m => m[1] as Card))

function checkCards(s: RoundState) {
  const all = [...s.players.flatMap(p => p.hand), ...s.middle, ...s.deck, ...s.discard, ...(s.packets?.cards.flat() ?? [])]
  assert.equal(all.length, 32)
  assert.equal(new Set(all).size, 32)
  if (!s.packets) {
    assert.equal(s.middle.length, 3)
    for (const p of s.players) if (!p.out || s.result) assert.ok(p.hand.length === 3 || p.out)
  }
}

/** No view may contain a card its owner hasn't seen: own hand, or face up on the table at some point. */
function checkSecrecy(s: RoundState, open: Set<Card>) {
  for (const id of [...s.players.map(p => p.id), null]) {
    const me = s.players.find(p => p.id === id && !p.out)
    const known = new Set([...open, ...(me?.hand ?? [])])
    if (me && s.packets && s.dealer === id && s.packets.viewed !== null) s.packets.cards[s.packets.viewed].forEach(c => known.add(c))
    if (s.result) Object.values(s.result.hands).flat().forEach(c => known.add(c))
    for (const c of cardsIn(JSON.stringify(viewFor(s, id)))) assert.ok(known.has(c), `${id} sieht ${c}`)
    // Beyond the event history, other hands must not be readable from the view either.
    const { log, middle, hand, result, packets, ...rest } = viewFor(s, id)
    void log; void middle; void hand; void result; void packets
    assert.equal(cardsIn(JSON.stringify(rest)).size, 0)
  }
}

export function playRound(ids: string[], seed: number, level: (id: string) => BotLevel, secrecy: boolean) {
  const random = seededRandomInt(seed)
  let now = 0
  let s = createRound({ id: `r${seed}`, playerIds: ids, dealerId: ids[seed % ids.length], stake: 3 }, { now, random })
  let open = new Set<Card>()
  let moves = 0
  let hands = 0
  while (s.phase !== 'finished') {
    assert.ok(++moves < 5000, 'die Runde endet nicht')
    now += 1000
    s.middle.forEach(c => open.add(c))
    checkCards(s)
    if (secrecy) checkSecrecy(s, open)
    if (s.phase === 'handover') {
      const r = startNextHand(s, { now, random })
      assert.ok(r.ok)
      s = r.state
      open = new Set()
      hands++
      continue
    }
    const id = toMove(s)!
    assert.ok(legalActions(s, id).length > 0, 'der Spieler am Zug kann immer etwas tun')
    for (const p of s.players) if (p.id !== id) assert.equal(legalActions(s, p.id).length, 0)
    // Now and then somebody lets the time run out.
    const r = random(40) === 0
      ? applyTimeout(s, { now: (now = Math.max(now, s.deadline!)), random })
      : applyAction(s, id, botMove(viewFor(s, id), level(id), random)!, { now, random })
    assert.ok(r.ok, r.ok ? '' : r.error)
    s = r.state
  }
  checkCards(s)
  assert.equal(s.players.filter(p => !p.out).length, 1)
  assert.equal(s.players.find(p => !p.out)!.id, s.winner)
  const rec = toRoundRecord(s)
  assert.equal(rec.players.reduce((n, p) => n + p.balance_change, 0), 0)
  assert.equal(rec.players.filter(p => p.is_winner).length, 1)
  assert.equal(rec.players.filter(p => p.was_first_eliminated).length, 1)
  assert.notEqual(rec.players.find(p => p.was_first_eliminated)!.player_id, s.winner)
  return { state: s, hands: hands + 1 }
}

export function simulate(n: number) {
  test(`Simulation: ${ROUNDS} Runden mit ${n} Spielern`, () => {
    const ids = [...'abcdefgh'].slice(0, n)
    for (let i = 0; i < ROUNDS; i++) {
      // Secrecy serializes every view after every move, so check it on every tenth round.
      playRound(ids, n * 100_000 + i, id => ((id.charCodeAt(0) + i) % 3 === 0 ? 'einfach' : 'normal'), i % 10 === 0)
    }
  })
}
