'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { botMove, type BotLevel } from '@/lib/go/bots'
import {
  applyAction, applyTimeout, createRound, startNextHand, toMove, type GoAction, type RoundState, type StepResult,
} from '@/lib/go/engine'
import { cryptoRandomInt } from '@/lib/go/random'
import { AWAY_TURN_MS, HANDOVER_MS, TURN_MS } from '@/lib/go/rules'
import type { Scenario } from '@/lib/go/scenarios'
import { viewFor } from '@/lib/go/view'
import type { Outcome } from '@/lib/go/outcome'

export type LocalTable = {
  me: string
  /** Clockwise from my left. */
  bots: string[]
  stake: number
  round: RoundState
  roundNo: number
  seasonId: string
  sessionId: string | null
  outcome: Outcome | null
  /** What to do in the current test situation. */
  hint: string | null
  /** The clock stands still since then. */
  pausedAt?: number | null
}

export type GoOptions = { level: BotLevel; turbo: boolean }

const TABLE_KEY = 'schnauz_go_table'
const OPTIONS_KEY = 'schnauz_go_options'

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') as T | null
  } catch {
    return null
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage unavailable: the game simply isn't kept over a reload */
  }
}

const ctx = () => ({ now: Date.now(), random: cryptoRandomInt })

/** Time didn't count while the app was closed or in the background. */
function restartClock(r: RoundState): RoundState {
  if (r.deadline === null) return r
  const mover = r.players.find(p => p.id === toMove(r))
  return { ...r, deadline: Date.now() + (r.phase === 'handover' ? HANDOVER_MS : mover?.away ? AWAY_TURN_MS : TURN_MS) }
}

/** Test stage 1: a complete table on this device, everybody else is a bot. */
export function useLocalGo() {
  const [table, setTable] = useState<LocalTable | null>(() => {
    const t = read<LocalTable>(TABLE_KEY)
    return t?.round ? (t.pausedAt ? t : { ...t, round: restartClock(t.round) }) : null
  })
  const [options, setOptionsState] = useState<GoOptions>(() => ({ level: 'normal', turbo: false, ...read<Partial<GoOptions>>(OPTIONS_KEY) }))
  const [autoplay, setAutoplay] = useState(false)
  const [hidden, setHidden] = useState(false)

  const current = useRef(table)
  const commit = useCallback((t: LocalTable | null) => {
    current.current = t
    setTable(t)
    write(TABLE_KEY, t)
  }, [])

  /** Applies a step if the round hasn't moved on meanwhile. */
  const step = useCallback((from: RoundState, run: (r: RoundState) => StepResult) => {
    const t = current.current
    if (!t || t.round !== from || t.pausedAt) return
    const r = run(from)
    if (r.ok) commit({ ...t, round: r.state, hint: r.state.handNo === from.handNo ? t.hint : null })
  }, [commit])

  const round = table?.round ?? null
  const me = table?.me ?? null
  const pausedAt = table?.pausedAt ?? null

  // Pause while the app is in the background.
  useEffect(() => {
    const onChange = () => {
      const t = current.current
      if (!document.hidden && t && !t.pausedAt) commit({ ...t, round: restartClock(t.round) })
      setHidden(document.hidden)
    }
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [commit])

  // Whatever happens next without me: bots, the pause after a hand, my time running out.
  useEffect(() => {
    if (!round || hidden || pausedAt || round.phase === 'finished') return
    const { turbo, level } = options
    const mover = toMove(round)
    const iAmOut = round.players.find(p => p.id === me)?.out
    let delay: number
    let run: (r: RoundState) => StepResult

    if (round.phase === 'handover') {
      delay = autoplay ? 400 : iAmOut ? (turbo ? 1500 : 5000) : Math.max(0, round.deadline! - Date.now())
      run = r => startNextHand(r, ctx())
    } else if (mover === me && !autoplay) {
      delay = Math.max(0, round.deadline! - Date.now()) + 50
      run = r => applyTimeout(r, ctx())
    } else {
      const think = autoplay ? 60 : turbo ? 220 : 3000 + cryptoRandomInt(1000)
      // A little longer after the moments everybody should notice.
      const last = round.log.at(-1)?.type
      const pause = autoplay || turbo ? 0 : last === 'knock' || last === 'newMiddle' ? 1300 : last === 'deal' ? 700 : 0
      delay = think + pause
      run = r => {
        const action = botMove(viewFor(r, mover), mover === me ? 'normal' : level, cryptoRandomInt)
        return action ? applyAction(r, mover!, action, ctx()) : { ok: false, error: 'wrongPhase' }
      }
    }
    const t = setTimeout(() => step(round, run), delay)
    return () => clearTimeout(t)
  }, [round, me, options, autoplay, hidden, pausedAt, step])

  const view = useMemo(() => {
    const v = round && viewFor(round, me)
    return v && pausedAt ? { ...v, deadline: null } : v
  }, [round, me, pausedAt])

  return {
    table,
    view,
    options,
    setOptions: (o: Partial<GoOptions>) => {
      const next = { ...options, ...o }
      setOptionsState(next)
      write(OPTIONS_KEY, next)
    },
    autoplay,
    setAutoplay,
    /** Time left while the clock stands still. */
    paused: pausedAt && round?.deadline ? { left: Math.max(0, round.deadline - pausedAt) } : null,
    setPaused(on: boolean) {
      const t = current.current
      if (!t || t.round.phase === 'finished' || on === !!t.pausedAt) return
      if (on) return commit({ ...t, pausedAt: Date.now() })
      const { deadline } = t.round
      commit({ ...t, pausedAt: null, round: { ...t.round, deadline: deadline && deadline + Date.now() - t.pausedAt! } })
    },

    /** Sits down at a new table (new session). */
    open(cfg: { me: string; bots: string[]; stake: number; seasonId: string }) {
      setAutoplay(false)
      const id = crypto.randomUUID()
      const ids = [cfg.me, ...cfg.bots]
      commit({
        ...cfg, roundNo: 1, sessionId: null, outcome: null, hint: null,
        round: createRound({ id, playerIds: ids, dealerId: cfg.me, stake: cfg.stake }, ctx()),
      })
    },
    /** Next round at the same table: whoever was out first deals. */
    nextRound(change: { bots?: string[]; stake?: number } = {}) {
      const t = current.current
      if (!t) return
      setAutoplay(false)
      const bots = change.bots ?? t.bots
      const stake = change.stake ?? t.stake
      const ids = [t.me, ...bots]
      const dealerId = t.round.firstOut && ids.includes(t.round.firstOut) ? t.round.firstOut : t.me
      commit({
        ...t, bots, stake, roundNo: t.roundNo + 1, outcome: null, hint: null, pausedAt: null,
        round: createRound({ id: crypto.randomUUID(), playerIds: ids, dealerId, stake }, ctx()),
      })
    },
    /** Replaces the running round by a prepared situation. */
    playScenario(s: Scenario, bots: string[]) {
      const t = current.current
      if (!t) return
      setAutoplay(false)
      commit({
        ...t, bots, outcome: null, hint: s.hint, pausedAt: null,
        roundNo: t.round.phase === 'finished' ? t.roundNo + 1 : t.roundNo,
        round: s.build([t.me, ...bots], ctx(), crypto.randomUUID(), t.stake),
      })
    },
    act(action: GoAction) {
      if (round && me) step(round, r => applyAction(r, me, action, ctx()))
    },
    nextHand() {
      if (round?.phase === 'handover') step(round, r => startNextHand(r, ctx()))
    },
    patch: useCallback((roundId: string, p: Partial<Pick<LocalTable, 'seasonId' | 'sessionId' | 'outcome'>>) => {
      const t = current.current
      if (t && t.round.id === roundId) commit({ ...t, ...p })
    }, [commit]),
    clearHint() {
      if (current.current) commit({ ...current.current, hint: null })
    },
    leave() {
      setAutoplay(false)
      commit(null)
    },
  }
}
