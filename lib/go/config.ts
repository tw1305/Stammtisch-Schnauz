/** Schnauz Go: switches and limits of the online game (rules of the cards: rules.ts). */

/**
 * While false the server only accepts test tables, whose rounds never reach the statistics.
 * Only to be changed on Tom's explicit word (docs/schnauz-go-prompt.md, section 8.1).
 */
export const GO_LIVE_ENABLED = false

/** Wrong PINs in a row until the profile is locked, and for how long. */
export const PIN_TRIES = 5
export const PIN_LOCK_MS = 15 * 60_000
/** A shorter admin code could be guessed; the server then refuses to use it. */
export const ADMIN_CODE_MIN = 12

/** Not heard of for this long: shown as offline, left out of a new round, can't stay host. */
export const OFFLINE_AFTER_MS = 90_000
/** Nobody there for this long: the table is closed and a running round doesn't count. */
export const ABANDONED_AFTER_MS = 30 * 60_000
/** A timeout is only carried out this much after the deadline, so a move sent in time still counts. */
export const LATE_MS = 1_000
/** How long a bot thinks (test tables), as at the local table. */
export const BOT_THINK_MS = 3_000
export const SEATS = 8
export const MAX_STAKE = 500
