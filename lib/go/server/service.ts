/**
 * Schnauz Go server: the referee. Reads the table, lets table.ts decide, saves the result.
 *
 * Two people can act at the same moment on different server instances. Therefore every save
 * names the version it is based on; if that is outdated, everything is read and checked again.
 */
import { randomUUID } from 'node:crypto'
import type { ChatMessage, GoCommand, GoSignal, LoginResponse, ServerError, TableResponse } from '../api.ts'
import { ADMIN_CODE_MIN, CHAT_HISTORY, CHAT_LIMIT, CHAT_WINDOW_MS } from '../config.ts'
import type { RandomInt } from '../random.ts'
import { toRoundRecord } from '../record.ts'
import { checkPin, hashPin, hashToken, isPin, newToken, sameSecret } from './pin.ts'
import type { GoStore, GoTable } from './store.ts'
import { advance, newTable, runCommand, tableView } from './table.ts'

const ATTEMPTS = 6
const RECENT = 40
const TOUCH_EVERY_MS = 15_000

export type ServiceOptions = { store: GoStore; random: RandomInt; now?: () => number; live: boolean; adminCode?: string; notify?: (s: GoSignal) => void }

export function createService({ store, random, now = Date.now, live, adminCode, notify = () => {} }: ServiceOptions) {
  const ctx = () => ({ now: now(), random })
  const allowed = (isTest: boolean): ServerError | null => (isTest || live ? null : 'notLive')
  const whoIs = (token: string | null, isTest: boolean) => (token ? store.playerByToken(hashToken(token), isTest) : Promise.resolve(null))

  /** Saves the table; null if somebody else was faster. */
  async function save(t: GoTable): Promise<GoTable | null> {
    if (!(await store.saveTable(t))) return null
    notify({ table: t.id, version: t.version + 1 })
    return { ...t, version: t.version + 1 }
  }

  /** Writes a finished real round to the statistics. If that fails, the next request tries again. */
  async function settle(t: GoTable): Promise<GoTable> {
    const { round, recorded } = t.state
    if (t.isTest || round?.phase !== 'finished' || recorded === round.id) return t
    try {
      const sessionId = await store.recordRound(t.id, toRoundRecord(round))
      return (await save({ ...t, sessionId, state: { ...t.state, recorded: round.id } })) ?? t
    } catch (e) {
      console.error('Schnauz Go: Runde konnte nicht gespeichert werden', e)
      return t
    }
  }

  /** The open table with everything done that is due by now. */
  async function current(isTest: boolean): Promise<GoTable | null> {
    for (let i = 0; i < ATTEMPTS; i++) {
      const t = await store.openTable(isTest)
      if (!t) return null
      const next = advance(t, ctx())
      const saved = next === t ? t : await save(next)
      if (!saved) continue
      const settled = await settle(saved)
      return settled.status === 'open' ? settled : null
    }
    throw new Error('Der Tisch ändert sich zu schnell')
  }

  const respond = (t: GoTable | null, me: string | null, error?: ServerError): TableResponse => {
    const time = now()
    return { now: time, me, table: t && t.status === 'open' ? tableView(t, me, time) : null, ...(error && { error }) }
  }

  /** `after`: id of the last chat message the device already has. */
  async function view(token: string | null, isTest: boolean, after = 0): Promise<TableResponse> {
    const no = allowed(isTest)
    if (no) return respond(null, null, no)
    const [me, t] = await Promise.all([whoIs(token, isTest), current(isTest)])
    const seat = me && t?.seats.find(s => s.playerId === me && !s.isBot)
    const touch = t && seat && now() - seat.lastSeen > TOUCH_EVERY_MS ? store.touch(t.id, me, now()) : null
    const messages = t && me ? await store.messages(t.id, after, CHAT_HISTORY) : []
    if (touch && seat) {
      await touch
      seat.lastSeen = now()
    }
    return { ...respond(t, me), messages }
  }

  async function command(token: string | null, isTest: boolean, c: GoCommand): Promise<TableResponse> {
    const no = allowed(isTest)
    if (no) return respond(null, null, no)
    const me = await whoIs(token, isTest)
    if (!me) return respond(await current(isTest), null, 'login')
    if (c.cmd === 'start' && !isTest && !(await store.hasSeason())) return respond(await current(isTest), me, 'noSeason')
    const profiles = c.cmd === 'addBot' ? await store.profiles() : []

    for (let i = 0; i < ATTEMPTS; i++) {
      const t = await current(isTest)
      if (!t) {
        if (c.cmd !== 'open') return respond(null, me, 'noTable')
        const fresh = newTable(randomUUID(), isTest, me, c.stake, now())
        fresh.state.recent = [c.id]
        if (!(await store.createTable(fresh))) continue
        notify({ table: fresh.id, version: fresh.version })
        return respond(fresh, me)
      }
      if (t.state.recent.includes(c.id)) return respond(t, me) // sent twice, already done
      const change = runCommand(t, me, c, { ...ctx(), profiles, newId: randomUUID() })
      if (!change.ok) return respond(t, me, change.error)
      const next = change.table
      const saved = await save({
        ...next,
        seats: next.seats.map(s => (s.playerId === me && !s.isBot ? { ...s, lastSeen: now() } : s)),
        state: { ...next.state, recent: [...next.state.recent, c.id].slice(-RECENT) },
      })
      if (saved) return respond(await settle(saved), me)
    }
    return respond(await current(isTest), me, 'busy')
  }

  /** Chat text or emoji of somebody at the table. */
  async function chat(token: string | null, isTest: boolean, m: Pick<ChatMessage, 'kind' | 'body'>): Promise<ServerError | null> {
    const no = allowed(isTest)
    if (no) return no
    const [me, t] = await Promise.all([whoIs(token, isTest), store.openTable(isTest)])
    if (!me) return 'login'
    if (!t) return 'noTable'
    if (!t.seats.some(s => s.playerId === me && !s.isBot)) return 'notSeated'
    if ((await store.messagesSince(t.id, me, now() - CHAT_WINDOW_MS)) >= CHAT_LIMIT) return 'tooFast'
    notify({ table: t.id, chat: await store.addMessage(t.id, { ...m, playerId: me, at: now() }) })
    return null
  }

  /**
   * Logs a device in. Without `pin` it only tells whether the profile already has one
   * (error "noPin" or "wrongPin"); `create` sets the PIN the first time.
   */
  async function login(playerId: string, pin: unknown, create: boolean, isTest: boolean): Promise<LoginResponse> {
    const no = (error: ServerError, more: { left?: number; lockedUntil?: number } = {}): LoginResponse => ({ ok: false, error, now: now(), ...more })
    const closed = allowed(isTest)
    if (closed) return no(closed)
    if (pin === undefined) return no((await store.hasPin(playerId, isTest)) ? 'pinExists' : 'noPin')
    if (!isPin(pin)) return no('badPin')
    const token = newToken()
    if (create) {
      if (!(await store.profiles()).includes(playerId)) return no('unknownProfile')
      if (!(await store.createPin(playerId, isTest, await hashPin(pin), hashToken(token)))) return no('pinExists')
      return { ok: true, playerId, token }
    }
    const attempt = await store.pinAttempt(playerId, isTest)
    if (!attempt) return no('noPin')
    const lockedUntil = attempt.lockedUntil ?? undefined
    if (!attempt.allowed || !attempt.pinHash) return no('pinLocked', { lockedUntil })
    if (!(await checkPin(pin, attempt.pinHash))) return attempt.left > 0 ? no('wrongPin', { left: attempt.left }) : no('pinLocked', { lockedUntil })
    await store.login(playerId, isTest, hashToken(token))
    return { ok: true, playerId, token }
  }

  /** Forgotten PIN: the profile can set a new one afterwards. */
  async function resetPin(playerId: string, code: unknown, isTest: boolean): Promise<ServerError | null> {
    const no = allowed(isTest)
    if (no) return no
    if (!adminCode || adminCode.length < ADMIN_CODE_MIN) return 'noAdminCode'
    if (typeof code !== 'string' || !sameSecret(code, adminCode)) return 'badAdminCode'
    await store.deletePin(playerId, isTest)
    return null
  }

  return { view, command, chat, login, resetPin }
}
export type GoService = ReturnType<typeof createService>
