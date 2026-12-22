'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  TEST_HEADER, TOKEN_HEADER, type CommandInput, type LoginResponse, type ServerError, type TableResponse, type TableView,
} from '@/lib/go/api'
import { isTestMode } from '@/lib/supabase/client'

const TOKEN_KEY = 'schnauz_go_token'
/** Longest wait between two looks at the table while the page is open. */
const POLL_MS = 2_500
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

  const started = useRef(0)
  const applied = useRef(0)
  /** This device's clock minus the server's. */
  const offset = useRef<number | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const refreshRef = useRef<() => void>(() => {})

  const schedule = useCallback((ms: number) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => refreshRef.current(), ms)
  }, [])

  const apply = useCallback((r: TableResponse, order: number) => {
    // An older answer arriving late must not turn the table back.
    if (order < applied.current) return
    applied.current = order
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
    if (r.error === 'notConfigured' || r.error === 'notLive') return schedule(BLOCKED_MS)
    const due = r.table?.dueAt ? r.table.dueAt - r.now + 80 : POLL_MS
    schedule(Math.min(POLL_MS, Math.max(300, due)))
  }, [schedule])

  const refresh = useCallback(async () => {
    if (document.hidden) return
    const order = ++started.current
    try {
      apply(await request<TableResponse>('table', 'GET'), order)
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
    setMe(null)
    void refresh()
  }, [refresh])

  return { table, me, loaded, online, blocked, sending, send, login, logout }
}
