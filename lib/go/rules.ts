/**
 * Schnauz Go: constants and house-rule decisions in one place.
 * The full rules are in docs/schnauz-go-prompt.md, section 3.
 */

/** Lives at the start of a round. At 0 a player "schwimmt"; the next loss puts them out. */
export const START_LIVES = 3
export const MIN_PLAYERS = 2
/** 32 cards: with 9 players there would be no three cards left for a new middle. */
export const MAX_PLAYERS = 8

/** Schieben: once per player and hand; a new middle does not give it back. */
export const SHOVES_PER_HAND = 1
/** Klopfen: only after this many own turns in the hand (= from the second lap on). */
export const TURNS_BEFORE_KNOCK = 1

/** Time per turn (and for the dealer's choice). */
export const TURN_MS = 30_000
/** Turn time of a player who is away. */
export const AWAY_TURN_MS = 5_000
/** So many timeouts in a row make a player "abwesend". */
export const AWAY_AFTER = 3
/** Pause after a hand to look at everybody's cards. */
export const HANDOVER_MS = 12_000

/**
 * Several players go out first in the same hand: only one may carry the "Erster
 * raus" flag. It is the one sitting closest after the dealer (clockwise).
 */
export function pickFirstOut(outIds: string[], clockwiseFromDealer: string[]): string | null {
  return clockwiseFromDealer.find(id => outIds.includes(id)) ?? null
}
