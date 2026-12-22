/**
 * Schnauz Go: prepared situations for the test panel and the unit tests.
 * Only for test tables. All cards not named are shuffled, so the deck stays complete.
 */
import { DECK, type Card } from './cards.ts'
import { createRound, type Ctx, type RoundState } from './engine.ts'
import { shuffle } from './random.ts'

export type Rig = {
  playerIds: string[]
  dealerId: string
  stake?: number
  id?: string
  lives?: Record<string, number>
  out?: string[]
  hands?: Record<string, Card[]>
  /** Dealer still has to choose between these packets. Left out: play is under way. */
  packets?: [Card[], Card[]]
  middle?: Card[]
  /** Next cards from the deck. */
  deckTop?: Card[]
  turn?: string
  turns?: Record<string, number>
  shoves?: Record<string, number>
  shoveRun?: number
  knockedBy?: string
  firstOut?: string
}

/** Builds a round in exactly this situation. */
export function rigRound(r: Rig, ctx: Ctx): RoundState {
  const s = createRound({ id: r.id ?? 'rig', playerIds: r.playerIds, dealerId: r.dealerId, stake: r.stake ?? 3 }, ctx)
  const named = [...Object.values(r.hands ?? {}).flat(), ...(r.packets ?? []).flat(), ...(r.middle ?? []), ...(r.deckTop ?? [])]
  if (new Set(named).size !== named.length) throw new Error('Karte doppelt vergeben')
  const rest = shuffle(DECK.filter(c => !named.includes(c)), ctx.random)
  const dealerChooses = !!r.packets

  for (const p of s.players) {
    p.lives = r.lives?.[p.id] ?? p.lives
    p.out = r.out?.includes(p.id) ?? false
    if (p.out) p.lives = 0
    p.turns = r.turns?.[p.id] ?? 0
    p.shoves = r.shoves?.[p.id] ?? 0
    p.hand = p.out || (dealerChooses && p.id === r.dealerId) ? [] : (r.hands?.[p.id] ?? rest.splice(0, 3))
  }
  s.firstOut = r.firstOut ?? r.out?.[0] ?? null
  if (dealerChooses) {
    s.packets = { cards: r.packets!, viewed: null }
  } else {
    s.packets = null
    s.phase = 'turn'
    s.middle = r.middle ?? rest.splice(0, 3)
    s.turn = r.turn ?? r.playerIds[0]
    s.knockedBy = r.knockedBy ?? null
    s.shoveRun = r.shoveRun ?? 0
  }
  s.deck = [...(r.deckTop ?? []), ...rest]
  return s
}

export type Scenario = {
  id: string
  title: string
  hint: string
  /** Number of players it needs, including me. */
  players: number
  build: (ids: string[], ctx: Ctx, id: string, stake: number) => RoundState
}

const LAST_LIFE = (ids: string[]) => Object.fromEntries(ids.map(id => [id, 0]))

/** `ids[0]` is me, the others are bots in clockwise order. */
export const SCENARIOS: Scenario[] = [
  {
    id: 'feuer-geben', title: 'Feuer beim Austeilen', players: 4,
    hint: 'Du hast drei Asse. Sobald der Geber gewählt hat, verlieren alle anderen ein Leben.',
    build: ([me, a, b, c], ctx, id, stake) =>
      rigRound({ id, stake, playerIds: [me, a, b, c], dealerId: c, hands: { [me]: ['EA', 'GA', 'HA'] }, packets: [['E7', 'G8', 'H9'], ['S7', 'E8', 'G9']] }, ctx),
  },
  {
    id: 'feuer-tausch', title: 'Feuer durch Tausch', players: 4,
    hint: 'Tausche die Schellen 7 gegen das Herz Ass.',
    build: ([me, a, b, c], ctx, id, stake) =>
      rigRound({ id, stake, playerIds: [me, a, b, c], dealerId: c, turn: me, hands: { [me]: ['EA', 'GA', 'S7'] }, middle: ['HA', 'E8', 'G9'] }, ctx),
  },
  {
    id: 'schnauz-geben', title: 'Schnauz beim Austeilen', players: 4,
    hint: 'Der Spieler links von dir hat Schnauz. Nur die niedrigste Hand verliert.',
    build: ([me, a, b, c], ctx, id, stake) =>
      rigRound({ id, stake, playerIds: [me, a, b, c], dealerId: c, hands: { [a]: ['HA', 'HK', 'HO'] }, packets: [['E7', 'E8', 'G9'], ['S7', 'G8', 'H9']] }, ctx),
  },
  {
    id: 'schnauz-tausch', title: 'Schnauz durch Tausch', players: 4,
    hint: 'Tausche die Gras 7 gegen den Eichel König.',
    build: ([me, a, b, c], ctx, id, stake) =>
      rigRound({ id, stake, playerIds: [me, a, b, c], dealerId: c, turn: me, hands: { [me]: ['EA', 'E10', 'G7'] }, middle: ['EK', 'H8', 'S9'] }, ctx),
  },
  {
    id: 'gleichstand', title: 'Gleichstand auf dem letzten Platz', players: 4,
    hint: 'Es wurde geklopft. Behalte deine Hand: Du und der Spieler links von dir haben beide 20 und verlieren beide.',
    build: ([me, a, b, c], ctx, id, stake) =>
      rigRound({
        id, stake, playerIds: [me, a, b, c], dealerId: b, turn: me, knockedBy: a, turns: { [me]: 1, [a]: 2, [b]: 2, [c]: 2 },
        hands: { [me]: ['EK', 'EO', 'G7'], [a]: ['GK', 'GO', 'E7'], [b]: ['HK', 'HO', 'H7'], [c]: ['SK', 'SO', 'S8'] }, middle: ['H8', 'S7', 'G8'],
      }, ctx),
  },
  {
    id: 'alle-raus', title: 'Alle würden ausscheiden', players: 2,
    hint: 'Ihr schwimmt beide. Behalte deine Hand: Bei 20 zu 20 wird das Blatt wiederholt.',
    build: ([me, a], ctx, id, stake) =>
      rigRound({
        id, stake, playerIds: [me, a], dealerId: a, turn: me, knockedBy: a, turns: { [me]: 1, [a]: 2 }, lives: LAST_LIFE([me, a]),
        hands: { [me]: ['EK', 'EO', 'G7'], [a]: ['GK', 'GO', 'E7'] }, middle: ['H8', 'S7', 'G8'],
      }, ctx),
  },
  {
    id: 'zwei-erste-raus', title: 'Zwei gleichzeitig als Erste raus', players: 4,
    hint: 'Behalte deine Hand. Die beiden Spieler links von dir scheiden aus; „Erster raus“ ist, wer nach dem Geber zuerst sitzt.',
    build: ([me, a, b, c], ctx, id, stake) =>
      rigRound({
        id, stake, playerIds: [me, a, b, c], dealerId: c, turn: me, knockedBy: a, turns: { [me]: 1, [a]: 2, [b]: 2, [c]: 2 }, lives: LAST_LIFE([a, b]),
        hands: { [me]: ['EA', 'EK', 'E7'], [a]: ['GK', 'GO', 'E8'], [b]: ['HK', 'HO', 'G7'], [c]: ['SK', 'SO', 'S8'] }, middle: ['H8', 'S7', 'G8'],
      }, ctx),
  },
  {
    id: 'alle-schieben', title: 'Alle schieben', players: 4,
    hint: 'Alle anderen haben gerade geschoben. Schiebst du auch, kommt eine neue Mitte.',
    build: ([me, a, b, c], ctx, id, stake) =>
      rigRound({
        id, stake, playerIds: [me, a, b, c], dealerId: me, turn: me, shoveRun: 3,
        turns: { [a]: 1, [b]: 1, [c]: 1 }, shoves: { [a]: 1, [b]: 1, [c]: 1 }, hands: { [me]: ['EA', 'G8', 'H9'] }, middle: ['E7', 'S8', 'G9'],
      }, ctx),
  },
  {
    id: 'geber', title: 'Ich bin Geber', players: 4,
    hint: 'Wähle einen der beiden Kartenstapel und entscheide dich.',
    build: ([me, a, b, c], ctx, id, stake) =>
      rigRound({
        id, stake, playerIds: [me, a, b, c], dealerId: me, hands: { [a]: ['EK', 'G7', 'S9'], [b]: ['EO', 'H7', 'S10'], [c]: ['EU', 'G9', 'H10'] },
        packets: [['SA', 'SK', 'E9'], ['H8', 'G10', 'S7']],
      }, ctx),
  },
  {
    id: 'finale', title: 'Finale zu zweit', players: 4,
    hint: 'Nur noch du und der Spieler links von dir, beide schwimmen.',
    build: ([me, a, b, c], ctx, id, stake) => {
      const s = rigRound({ id, stake, playerIds: [me, a, b, c], dealerId: a, out: [b, c], turn: me, lives: LAST_LIFE([me, a]) }, ctx)
      return { ...s, reachedFinal: [me, a] }
    },
  },
  {
    id: 'acht', title: 'Tisch mit 8 Spielern', players: 8,
    hint: 'Voller Tisch. Passt alles auf den Bildschirm?',
    build: (ids, ctx, id, stake) => createRound({ id, stake, playerIds: ids, dealerId: ids[ids.length - 1] }, ctx),
  },
  {
    id: 'zeit', title: 'Zeit läuft ab', players: 3,
    hint: 'Du hast noch 5 Sekunden. Tu nichts: Es wird automatisch geschoben.',
    build: ([me, a, b], ctx, id, stake) => {
      const s = rigRound({ id, stake, playerIds: [me, a, b], dealerId: b, turn: me, hands: { [me]: ['EA', 'G8', 'H9'] }, middle: ['E7', 'S8', 'G9'] }, ctx)
      return { ...s, deadline: ctx.now + 5000 }
    },
  },
]
