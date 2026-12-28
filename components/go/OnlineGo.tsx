'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CoinRain } from '@/components/ui/GameEffects'
import RoundResultModal from '@/components/ui/RoundResultModal'
import { useServerGo } from '@/hooks/useServerGo'
import { useSessionMarks } from '@/hooks/useSessionMarks'
import { possibleWin, stormFor } from '@/lib/effects'
import { animationsEnabled, feedbackWinner } from '@/lib/feedback'
import type { CommandInput } from '@/lib/go/api'
import { saveTestRound } from '@/lib/go/local-store'
import { roundOutcome, type Outcome } from '@/lib/go/outcome'
import { listNames, serverText } from '@/lib/go/text'
import { clearStatsCache, computePlayerTotals, computeSeasonBalances, type TableTotals } from '@/lib/stats'
import { createClient, isTestMode } from '@/lib/supabase/client'
import type { Player, RoundPlayer, Season } from '@/types/database'
import { ChatPanel, EmojiBar, IconButton } from './Chat'
import GoGame from './GoGame'
import OnlineLobby from './OnlineLobby'
import OnlineTestPanel from './OnlineTestPanel'

const RESULT_KEY = 'schnauz_go_online_result'
/** The last round of a table on this device: its local session, and the result screen's extras. */
type Kept = { tableId: string; sessionId: string | null; roundId: string | null; outcome: Outcome | null }

function readKept(): Kept | null {
  try {
    return JSON.parse(localStorage.getItem(RESULT_KEY) || 'null') as Kept | null
  } catch {
    return null
  }
}

const READ_KEY = 'schnauz_go_read'
/** Id of the last chat message read on this device. */
function readUpTo(): number {
  try {
    return Number(sessionStorage.getItem(READ_KEY)) || 0
  } catch {
    return 0
  }
}

type Stats = { key: string; totals: Map<string, TableTotals>; balances: Record<string, number> }

/**
 * Schnauz Go over the server: several devices, one table. In test mode finished rounds go into this
 * device's test data; otherwise the server has written them to the statistics and they are read from there.
 */
export default function OnlineGo({ players, season, onBack, onBots }: { players: Player[]; season: Season | null; onBack: () => void; onBots?: () => void }) {
  const supabase = createClient()
  const [testMode] = useState(isTestMode)
  const go = useServerGo()
  const { table, me, messages, say } = go
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null)
  const [resultFor, setResultFor] = useState<string | null>(null)
  /** Finished round I have already left for the lobby. */
  const [closed, setClosed] = useState<string | null>(null)
  const [coinRain, setCoinRain] = useState(false)
  const [open, setOpen] = useState<'chat' | 'emojis' | 'test' | null>(null)
  const [reactions, setReactions] = useState<Record<string, { id: number; emoji: string }>>({})
  const [read, setRead] = useState(readUpTo)
  const [kept, setKeptState] = useState(readKept)
  const [saved, setSaved] = useState(0)
  const [stats, setStats] = useState<Stats | null>(null)

  const setKept = useCallback((k: Kept) => {
    setKeptState(k)
    try {
      localStorage.setItem(RESULT_KEY, JSON.stringify(k))
    } catch {
      /* the result screen then works without streaks after a reload */
    }
  }, [])

  const { send: sendCommand } = go
  const send = useCallback(async (c: CommandInput) => {
    const error = await sendCommand(c)
    if (error) setToast(t => ({ id: (t?.id ?? 0) + 1, text: serverText(error) }))
    return error
  }, [sendCommand])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4000)
    return () => clearTimeout(t)
  }, [toast])

  // Emojis pop up over the player, but only those sent while I'm watching.
  const shown = useRef(0)
  useEffect(() => {
    const fresh = messages.filter(m => m.kind === 'emoji' && m.live && m.id > shown.current)
    if (fresh.length === 0) return
    shown.current = fresh.at(-1)!.id
    setReactions(old => ({ ...old, ...Object.fromEntries(fresh.map(m => [m.playerId, { id: m.id, emoji: m.body }])) }))
    for (const m of fresh) {
      setTimeout(() => setReactions(old => {
        if (old[m.playerId]?.id !== m.id) return old
        const rest = { ...old }
        delete rest[m.playerId]
        return rest
      }), 3000)
    }
  }, [messages])

  const texts = useMemo(() => messages.filter(m => m.kind === 'text'), [messages])
  const lastText = texts.at(-1)?.id ?? 0
  useEffect(() => {
    if (open !== 'chat' || lastText <= read) return
    setRead(lastText) // eslint-disable-line react-hooks/set-state-in-effect
    try {
      sessionStorage.setItem(READ_KEY, String(lastText))
    } catch {
      /* shown as unread again after a reload */
    }
  }, [open, lastText, read])
  const unread = open !== 'chat' && texts.some(m => m.id > read && m.playerId !== me)

  const speak = useCallback(async (kind: 'text' | 'emoji', body: string) => {
    const error = await say(kind, body)
    if (error) setToast(t => ({ id: (t?.id ?? 0) + 1, text: serverText(error) }))
    return !error
  }, [say])

  const byId = useMemo(() => new Map(players.map(p => [p.id, p])), [players])
  const bots = useMemo(() => new Set(table?.seats.filter(s => s.isBot).map(s => s.playerId)), [table])
  const round = table?.round ?? null
  const record = table?.record ?? null
  const mine = kept && table && kept.tableId === table.id ? kept : null
  const ids = round ? round.players.map(p => p.id).join(',') : ''

  // Streaks and balances, loaded again after every saved round.
  const savedLive = !testMode && record && table?.saved ? record.round.go_round_id : null
  const statsKey = `${ids}|${season?.id ?? ''}|${saved}|${savedLive ?? ''}`
  useEffect(() => {
    if (!ids || !season) return
    let cancelled = false
    Promise.all([computePlayerTotals(supabase, ids.split(',')), computeSeasonBalances(supabase, season.id)])
      .then(([totals, balances]) => { if (!cancelled) setStats({ key: statsKey, totals, balances }) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [supabase, statsKey, ids, season])

  // Test table: the finished round goes into the local test data only, never to the server's statistics.
  const ready = stats?.key === statsKey ? stats : null
  const [liveOutcome, setLiveOutcome] = useState<{ roundId: string; outcome: Outcome } | null>(null)
  const ownOutcome = testMode ? mine : liveOutcome
  const outcome = record && ownOutcome?.roundId === record.round.go_round_id ? ownOutcome.outcome : null
  const tableId = table?.id
  const sessionId = (testMode ? mine?.sessionId : table?.sessionId) ?? null
  useEffect(() => {
    if (!record || !table?.isTest || !tableId || !season || !ready || outcome) return
    const roundId = record.round.go_round_id
    const known = readKept() // another tab of this device may have been faster
    const extras = known?.roundId === roundId && known.outcome
      ? known.outcome
      : roundOutcome(record, ready.totals, ready.balances, id => byId.get(id)?.name ?? '?')
    let cancelled = false
    saveTestRound(record, { seasonId: season.id, sessionId })
      .then(s => {
        if (cancelled) return
        setKept({ tableId, sessionId: s, roundId, outcome: extras })
        setSaved(n => n + 1)
      })
      .catch(e => { if (!cancelled) setToast({ id: 0, text: e instanceof Error ? e.message : 'Runde konnte nicht gespeichert werden' }) })
    return () => { cancelled = true }
  }, [record, table?.isTest, tableId, season, ready, outcome, sessionId, byId, setKept])

  // Real table: the round is already in the statistics, so streak and milestones start from the values without it.
  useEffect(() => {
    if (!record || !savedLive || !season || outcome) return
    let cancelled = false
    clearStatsCache()
    Promise.all([computePlayerTotals(supabase, ids.split(','), savedLive), computeSeasonBalances(supabase, season.id, savedLive)])
      .then(([totals, balances]) => {
        if (!cancelled) setLiveOutcome({ roundId: savedLive, outcome: roundOutcome(record, totals, balances, id => byId.get(id)?.name ?? '?') })
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [supabase, record, savedLive, season, outcome, ids, byId])

  const { noobSigns, rainClouds } = useSessionMarks(sessionId, table?.running ? (round?.id ?? null) : null, `${saved}|${savedLive ?? ''}`)

  if (!go.loaded) return <div className="flex h-full items-center justify-center text-[#7C7461]">Verbinde …</div>
  if (go.blocked) {
    return (
      <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center px-6 text-center">
        <p className="font-[family-name:var(--font-display)] text-2xl font-bold text-[#23201A]">Noch nicht so weit</p>
        <p className="mt-2 text-[#5F5746]">{serverText(go.blocked)}</p>
        {onBots && <button onClick={onBots} className="mt-6 min-h-12 rounded-2xl bg-[#2E6B3A] px-6 font-semibold text-white">Gegen Bots spielen</button>}
        <button onClick={onBack} className="mt-2 min-h-11 px-6 text-sm font-semibold text-[#5F5746]">Zurück</button>
      </div>
    )
  }

  const nameOf = (id: string) => byId.get(id)?.name ?? '?'
  const meNow = round?.players.find(p => p.id === me)
  const finished = round?.phase === 'finished' ? round : null
  // Everybody sees a running round; a finished one stays for those who played until they go on.
  const playing = !!table && !!round && (table.running || (!!meNow && closed !== round.id))
  const waiting = round?.phase !== 'handover' ? null
    : !meNow || meNow.out ? ''
    : table!.ready.includes(meNow.id)
    ? listNames(round.players.filter(p => !p.out && !p.away && !bots.has(p.id) && !table!.ready.includes(p.id)).map(p => nameOf(p.id)))
    : null

  const toLobby = () => {
    setResultFor(null)
    setCoinRain(false)
    if (round) setClosed(round.id)
  }
  const isHost = !!me && table?.host === me
  const seated = !!me && !!table?.seats.some(s => s.playerId === me)
  const toggle = (what: NonNullable<typeof open>) => setOpen(o => (o === what ? null : what))
  const chatButton = <IconButton label={unread ? 'Chat öffnen, neue Nachrichten' : 'Chat öffnen'} icon="💬" dot={unread} onClick={() => toggle('chat')} />
  const testButton = testMode && <IconButton label="Testpanel öffnen" icon="🧪" onClick={() => toggle('test')} />
  const resultPlayers: RoundPlayer[] = record && finished
    ? record.players.map(p => ({ ...p, id: p.player_id, round_id: finished.id, player: byId.get(p.player_id) }))
    : []

  return (
    <div className="relative h-full">
      {playing ? (
        <GoGame
          view={round}
          players={byId}
          bots={bots}
          roundNo={table.roundNo}
          onAct={action => send({ cmd: 'act', roundId: round.id, seq: round.log.at(-1)!.seq, action })}
          onRefresh={() => void go.refresh()}
          onNext={() => {
            if (!finished) return void send({ cmd: 'ready' })
            setResultFor(finished.id)
            feedbackWinner({ firstBlood: table.roundNo === 1 })
            if (animationsEnabled()) setCoinRain(true)
          }}
          onLeave={() => {
            if (finished) toLobby()
            else if (!meNow || meNow.out || confirm('Tisch verlassen? Die Runde läuft weiter, deine Züge macht dann die Uhr. Du kannst jederzeit zurückkommen.')) onBack()
          }}
          waitingFor={waiting}
          onPause={table.isTest && seated ? on => void send({ cmd: 'pause', on }) : undefined}
          paused={table.paused}
          resultOpen={resultFor === round.id}
          reactions={reactions}
          tools={
            <>
              {seated && <IconButton label="Emoji senden" icon="😊" onClick={() => toggle('emojis')} />}
              {seated && chatButton}
              {testButton}
            </>
          }
          winStreaks={stats ? new Map([...stats.totals].map(([id, t]) => [id, t.streak])) : undefined}
          noobSigns={noobSigns}
          rainClouds={rainClouds}
        />
      ) : (
        <OnlineLobby go={go} send={c => void send(c)} players={players} onBack={onBack} onBots={onBots} chat={<>{chatButton}{testButton}</>} />
      )}

      {open === 'emojis' && playing && (
        <EmojiBar onClose={() => setOpen(null)} onPick={e => { setOpen(null); void speak('emoji', e) }} />
      )}
      {open === 'chat' && seated && (
        <ChatPanel messages={texts} me={me!} players={byId} onSend={t => speak('text', t)} onClose={() => setOpen(null)} />
      )}
      {open === 'test' && <OnlineTestPanel go={go} send={c => void send(c)} onClose={() => setOpen(null)} />}

      {playing && meNow?.away && !finished && !table.paused && (
        <button onClick={() => void send({ cmd: 'back' })} className="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-2 bg-black/60 text-white">
          <span className="text-4xl">💤</span>
          <span className="font-[family-name:var(--font-display)] text-2xl font-bold">Du giltst als abwesend</span>
          <span className="rounded-2xl bg-[#2E6B3A] px-6 py-3 font-semibold">Ich bin wieder da</span>
        </button>
      )}

      {!go.online && (
        <p role="status" className="absolute inset-x-0 top-0 z-[70] mx-auto w-fit rounded-b-xl bg-[#B3261E] px-4 py-1.5 text-sm font-semibold text-white shadow-lg">{go.cut ? 'Verbindung getrennt (Test)' : 'Keine Verbindung, neuer Versuch …'}</p>
      )}
      {toast && (
        <p key={toast.id} role="alert" className="absolute inset-x-6 bottom-24 z-[70] mx-auto w-fit max-w-sm rounded-xl bg-[#23201A] px-4 py-2.5 text-center text-sm font-medium text-white shadow-lg">{toast.text}</p>
      )}

      {finished && record && resultFor === finished.id && (
        <RoundResultModal
          winnerId={finished.winner!}
          winnerStreak={outcome?.winnerStreak ?? 1}
          players={resultPlayers}
          sessionBalances={stats?.balances ?? {}}
          firstBlood={table!.roundNo === 1}
          storm={stormFor(possibleWin(finished.stake, finished.players.length))}
          milestones={outcome?.milestones ?? []}
          newRoundLabel={isHost ? undefined : 'Zum Tisch'}
          playersLabel="👥 Plätze & Einsatz"
          endLabel="🚪 Aufstehen"
          onNewRound={() => {
            toLobby()
            if (isHost) void send({ cmd: 'start' })
          }}
          onManagePlayers={toLobby}
          onEndSession={() => {
            toLobby()
            void send({ cmd: 'leave' })
          }}
        />
      )}
      {coinRain && <CoinRain onDone={() => setCoinRain(false)} />}
    </div>
  )
}
