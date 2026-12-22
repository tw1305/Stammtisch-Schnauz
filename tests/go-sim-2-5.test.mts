// Schnauz Go simulation, part of go-sim.mts — run with `npm test`.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { playRound, simulate } from './go-sim.mts'

for (const n of [2, 3, 4, 5]) simulate(n)

test('Bots: „normal“ schlägt „einfach“ deutlich, eine Runde bleibt überschaubar', () => {
  let wins = 0
  let hands = 0
  for (let i = 0; i < 600; i++) {
    const r = playRound(['a', 'b', 'c'], 900_000 + i, id => (id === 'a' ? 'normal' : 'einfach'), false)
    if (r.state.winner === 'a') wins++
    hands += r.hands
  }
  assert.ok(wins > 300, `nur ${wins} von 600 gewonnen`)
  assert.ok(hands / 600 < 15, `${hands / 600} Blätter pro Runde`)
})
