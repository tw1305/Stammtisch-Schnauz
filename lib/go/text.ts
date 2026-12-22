/** Schnauz Go: German wording for errors and results. */
import type { GoError, HandResult } from './engine.ts'

export const ERROR_TEXT: Record<GoError, string> = {
  unknownPlayer: 'Du spielst in dieser Runde nicht mit.',
  notYourTurn: 'Du bist noch nicht dran.',
  wrongPhase: 'Das geht gerade nicht.',
  alreadyLooked: 'Du hast schon einen Kartenstapel angesehen.',
  lookFirst: 'Sieh dir zuerst einen Kartenstapel an.',
  badCard: 'Diese Karte gibt es nicht.',
  shoveUsed: 'Man darf nur einmal pro Blatt schieben.',
  shoveAfterKnock: 'Es wurde geklopft: Tausche oder behalte deine Karten.',
  knockTooEarly: 'Klopfen geht erst ab dem zweiten Umlauf.',
  alreadyKnocked: 'Es wurde schon geklopft.',
  stayOnlyAfterKnock: 'Behalten geht erst, wenn jemand geklopft hat.',
  tooEarly: 'Die Zeit ist noch nicht abgelaufen.',
}

/** "A", "A und B", "A, B und C" */
export function listNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`
}

/** Headline of a finished hand. `me` is addressed as "du". */
export function resultTitle(r: HandResult, me: string | null, name: (id: string) => string): string {
  const who = listNames(r.by.map(id => (id === me ? 'dir' : name(id))))
  if (r.reason === 'feuer') return `🔥 Feuer von ${who}!`
  if (r.reason === 'schnauz') return `⭐ Schnauz von ${who}!`
  return r.by[0] === me ? '✊ Du hast geklopft' : `✊ ${who} hat geklopft`
}

/** Who loses what, or null if there is nothing to add to the list below. */
export function resultText(r: HandResult, me: string | null, name: (id: string) => string): string | null {
  if (r.replay) return 'Alle wären raus: Das Blatt wird wiederholt, niemand verliert ein Leben.'
  if (r.out.length > 0) {
    const mine = !!me && r.out.includes(me)
    const names = listNames([...(mine ? ['Du'] : []), ...r.out.filter(id => id !== me).map(name)])
    return `${names} ${mine ? (r.out.length > 1 ? 'seid' : 'bist') : r.out.length > 1 ? 'sind' : 'ist'} raus.`
  }
  if (r.losers.length > 1) return `${r.losers.length} Spieler verlieren ein Leben.`
  return r.losers[0] === me ? 'Du verlierst ein Leben.' : `${name(r.losers[0])} verliert ein Leben.`
}
