'use client'

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  GO_EVENT, TEST_HEADER, TOKEN_HEADER, goTopic, type ChatMessage, type CommandInput, type GoSignal, type LoginResponse,
  type ServerError, type TableResponse, type TableView,
} from '@/lib/go/api'
import { toMove } from '@/lib/go/engine'
import { isTestMode } from '@/lib/supabase/client'

const TOKEN_KEY = 'schnauz_go_token'
/** Looks at the table without being told: always while there is no signal channel ... */
const POLL_MS = 3_000
/**
 * ... and with one, too, in case a signal gets lost (short dead spot, phone just unlocked). While I'm waiting
 * for the others this has to be quick: a missed signal means grey buttons although it's already my turn.
 */
const waitMs = (t: TableView | null, me: string | null) => (!t?.running ? 15_000 : t.round && toMove(t.round) === me ? 8_000 : POLL_MS)
/** Shortest time between two looks because of signals. */
const SIGNAL_GAP_MS = 200
/** ... and while the server can't run the game at all. */
const BLOCKED_MS = 30_000
const TIMEOUT_MS = 12_000

/** In test mode every tab may be a different player; otherwise the device stays logged in. */
const tokenStore = () => (isTestMode() ? sessionStorage : localStorage)
function readToken(): string | null {
  try {
    return tokenStore().getItem(TOKEN_KEY)
  } catch {
    return null
  }
}
function writeToken(token: string | null) {
  try {
    if (token) tokenStore().setItem(TOKEN_KEY, token)
    else tokenStore().removeItem(TOKEN_KEY)
  } catch {
    /* not remembered: the PIN is asked for again after a reload */
  }
}

async function request<T>(path: string, method: 'GET' | 'POST' | 'DELETE', body?: unknown): Promise<T> {
  const token = readToken()
  const res = await fetch(`/api/go/${path}`, {
    method,
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { [TOKEN_HEADER]: token }),
      ...(isTestMode() && { [TEST_HEADER]: '1' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const answer = (await res.json()) as T & { error?: ServerError }
  // Trouble on the server says nothing about the table: treated like no connection.
  if (answer.error === 'failed') throw new Error('failed')
  return answer
}

/** Deletes a forgotten PIN with the admin code; returns what went wrong. */
export async function resetPin(playerId: string, code: string): Promise<ServerError | null> {
  try {
    const r = await request<{ ok: boolean; error?: ServerError }>('pin', 'DELETE', { playerId, code })
    return r.ok ? null : (r.error ?? 'failed')
  } catch {
    return 'failed'
  }
}

let signalClient: SupabaseClient | null = null
/** Its own connection for the signals: in test mode the app's normal client has none. */
const signals = () => (signalClient ??= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false, storageKey: 'schnauz_go_signals' },
}))

export type ServerGo = ReturnType<typeof useServerGo>

/** The online table: asks the server, sends commands. The server decides everything. */
export function useServerGo() {
  const [table, setTable] = useState<TableView | null>(null)
  const [me, setMe] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [online, setOnline] = useState(true)
  /** The server can't run the game at all (not set up, not released). */
  const [blocked, setBlocked] = useState<ServerError | null>(null)
  const [sending, setSending] = useState(false)
  /** Test button: this device behaves as if it had lost its connection. */
  const [cut, setCutState] = useState(false)
  /** `live`: arrived while watching, not from the history. */
  const [messages, setMessages] = useState<(ChatMessage & { live: boolean })[]>([])

  const started = useRef(0)
  const applied = useRef(0)
  /** Newest state of the table on this device. */
  const known = useRef<{ id: string; version: number } | null>(null)
  /** Chat already here: table, last message, and whether the history has been loaded. */
  const chatSeen = useRef<{ table: string; last: number } | null>(null)
  const cutRef = useRef(false)
  /** Signals from the server are arriving. */
  const live = useRef(false)
  /** This device's clock minus the server's. */
  const offset = useRef<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const refreshRef = useRef<() => void>(() => {})

  const schedule = useCallback((ms: number) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => refreshRef.current(), ms)
  }, [])

  const apply = useCallback((r: TableResponse, order: number) => {
    // Answers can overtake each other. For the same table the version decides, otherwise the order.
    const same = !!r.table && known.current?.id === r.table.id
    if (same ? r.table!.version < known.current!.version : order < applied.current) return
    applied.current = Math.max(applied.current, order)
    known.current = r.table && { id: r.table.id, version: r.table.version }
    const diff = Date.now() - r.now
    // Small differences are only network delay; following them would make the countdown jump.
    if (offset.current === null || Math.abs(diff - offset.current) > 700) offset.current = diff
    const shift = offset.current
    setOnline(true)
    setLoaded(true)
    setMe(r.me)
    if (!r.me && readToken() && !r.error) writeToken(null) // logged in elsewhere or PIN reset
    setBlocked(r.error === 'notConfigured' || r.error === 'notLive' ? r.error : null)
    setTable(prev => {
      const t = r.table
      if (!t) return null
      if (prev && prev.id === t.id && prev.version === t.version && prev.round?.me === t.round?.me) return { ...t, round: prev.round }
      return { ...t, round: t.round && { ...t.round, deadline: t.round.deadline && t.round.deadline + shift } }
    })
    if (!r.table) {
      chatSeen.current = null
      setMessages([])
    } else if (r.messages && r.me) {
      const first = chatSeen.current?.table !== r.table.id
      const last = first ? 0 : chatSeen.current!.last
      const added = r.messages.filter(m => m.id > last).map(m => ({ ...m, live: !first }))
      chatSeen.current = { table: r.table.id, last: added.at(-1)?.id ?? last }
      if (first || added.length > 0) setMessages(list => (first ? added : [...list, ...added].slice(-200)))
    }
    if (r.error === 'notConfigured' || r.error === 'notLive') return schedule(BLOCKED_MS)
    const longest = live.current ? waitMs(r.table, r.me) : POLL_MS
    // Usually one device reports a move that is due; the others then hear of it by signal.
    const due = r.table?.dueAt ? r.table.dueAt - r.now + 80 + (live.current ? Math.random() * 400 : 0) : longest
    schedule(Math.min(longest, Math.max(300, due)))
  }, [schedule])

  const refresh = useCallback(async () => {
    if (document.hidden || cutRef.current) return
    const order = ++started.current
    try {
      apply(await request<TableResponse>(`table?after=${chatSeen.current?.last ?? 0}`, 'GET'), order)
    } catch {
      setOnline(false)
      setLoaded(true)
      schedule(POLL_MS)
    }
  }, [apply, schedule])

  useEffect(() => {
    refreshRef.current = () => void refresh()
    refreshRef.current()
    const again = () => refreshRef.current()
    document.addEventListener('visibilitychange', again)
    window.addEventListener('online', again)
    return () => {
      document.removeEventListener('visibilitychange', again)
      window.removeEventListener('online', again)
      if (timer.current) clearTimeout(timer.current)
      refreshRef.current = () => {}
    }
  }, [refresh])

  /** Sends a command; returns what went wrong. A lost answer is asked for once more with the same id. */
  const send = useCallback(async (command: CommandInput): Promise<ServerError | null> => {
    if (cutRef.current) return 'offline'
    const body = { ...command, id: crypto.randomUUID() }
    setSending(true)
    try {
      for (let i = 0; ; i++) {
        const order = ++started.current
        try {
          const r = await request<TableResponse>('table', 'POST', body)
          if (r.error !== 'badRequest') apply(r, order)
          return r.error ?? null
        } catch {
          if (i > 0) {
            setOnline(false)
            schedule(POLL_MS)
            return 'failed'
          }
        }
      }
    } finally {
      setSending(false)
    }
  }, [apply, schedule])

  // Signals: the server says that something has changed, this device then looks for itself.
  useEffect(() => {
    if (cut) return
    let next = 0
    let waiting: ReturnType<typeof setTimeout> | null = null
    const look = () => {
      if (waiting) return
      waiting = setTimeout(() => {
        waiting = null
        next = Date.now() + SIGNAL_GAP_MS
        refreshRef.current()
      }, Math.max(0, next - Date.now()))
    }
    const channel = signals()
      .channel(goTopic(isTestMode()))
      .on('broadcast', { event: GO_EVENT }, ({ payload }: { payload: GoSignal }) => {
        const table = known.current?.id === payload.table ? known.current : null
        const news = !table || (payload.version ?? 0) > table.version || (payload.chat ?? 0) > (chatSeen.current?.last ?? 0)
        if (news) look() // otherwise it is the echo of what I have just done
      })
      .subscribe(status => {
        const was = live.current
        live.current = status === 'SUBSCRIBED'
        // Whatever happened while no signals came in is looked up now.
        if (live.current !== was) look()
      })
    return () => {
      live.current = false
      if (waiting) clearTimeout(waiting)
      void signals().removeChannel(channel)
    }
  }, [cut])

  const setCut = useCallback((on: boolean) => {
    cutRef.current = on
    setCutState(on)
    setOnline(!on)
    if (on && timer.current) clearTimeout(timer.current)
    if (!on) refreshRef.current()
  }, [])

  /** Says something at the table; returns what went wrong. */
  const say = useCallback(async (kind: ChatMessage['kind'], body: string): Promise<ServerError | null> => {
    if (cutRef.current) return 'offline'
    try {
      const r = await request<{ ok: boolean; error?: ServerError }>('chat', 'POST', { kind, body })
      if (r.ok) await refresh()
      return r.ok ? null : (r.error ?? 'failed')
    } catch {
      return 'failed'
    }
  }, [refresh])

  const login = useCallback(async (playerId: string, pin?: string, create = false): Promise<LoginResponse> => {
    try {
      const r = await request<LoginResponse>('login', 'POST', { playerId, pin, create })
      if (r.ok) {
        writeToken(r.token)
        await refresh()
      }
      return r
    } catch {
      return { ok: false, error: 'failed', now: Date.now() }
    }
  }, [refresh])

  const logout = useCallback(() => {
    writeToken(null)
    chatSeen.current = null
    setMessages([])
    setMe(null)
    void refresh()
  }, [refresh])

  return { table, me, loaded, online, blocked, sending, messages, cut, setCut, send, say, refresh, login, logout }
}
