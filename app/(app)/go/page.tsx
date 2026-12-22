'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import GoGame from '@/components/go/GoGame'
import GoLobby from '@/components/go/GoLobby'
import GoTestPanel from '@/components/go/GoTestPanel'
import OnlineGo from '@/components/go/OnlineGo'
import { CoinRain } from '@/components/ui/GameEffects'
import RoundResultModal from '@/components/ui/RoundResultModal'
import { TEST_BANNER_HEIGHT } from '@/components/ui/TestModeBanner'
import { useLocalGo } from '@/hooks/useLocalGo'
import { GO_LIVE_ENABLED } from '@/lib/go/config'
import { useSessionMarks } from '@/hooks/useSessionMarks'
import { stormFor, possibleWin } from '@/lib/effects'
import { animationsEnabled, feedbackWinner, initFeedback } from '@/lib/feedback'
import { saveTestRound } from '@/lib/go/local-store'
import { roundOutcome } from '@/lib/go/outcome'
import { toRoundRecord } from '@/lib/go/record'
import { computePlayerTotals, computeSeasonBalances, loadPlayers, type TableTotals } from '@/lib/stats'
import { createClient, isTestMode } from '@/lib/supabase/client'
import type { Player, RoundPlayer, Season } from '@/types/database'

/** The game fills the screen; the negative margin cancels the layout's space for the bottom nav (hidden here). */
const screen = (banner: number): React.CSSProperties => ({ height: `calc(100dvh - ${banner}px - env(safe-area-inset-bottom))`, marginBottom: '-6rem' })
const SCREEN = screen(TEST_BANNER_HEIGHT)

const noSubscription = () => () => {}

export default function GoPage() {
  // null while rendering on the server: test mode is only known on the device.
  const testMode = useSyncExternalStore(noSubscription, isTestMode, () => null)
  if (testMode === null) return null
  if (!testMode && !GO_LIVE_ENABLED) {
    return (
      <div className="mx-auto max-w-md px-6 pt-16 text-center">
        <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold text-[#23201A]">Schnauz Go</h1>
        <p className="mt-3 text-[#7C7461]">Der Online-Modus ist noch in Arbeit und nur im Testmodus spielbar.</p>
        <Link href="/einstellungen" className="mt-6 inline-block rounded-2xl bg-[#2E6B3A] px-6 py-3.5 font-semibold text-white">Zu den Einstellungen</Link>
      </div>
    )
  }
  return <GoStart testMode={testMode} />
}

const MODE_KEY = 'schnauz_go_mode'

/** Loads players and season, then the online table or (only in test mode) the bot table on this device. */
function GoStart({ testMode }: { testMode: boolean }) {
  const router = useRouter()
  const supabase = createClient()
  const [players, setPlayers] = useState<Player[] | null>(null)
  const [season, setSeason] = useState<Season | null>(null)
  const [online, setOnline] = useState(() => !testMode || sessionStorage.getItem(MODE_KEY) === 'online')

  useEffect(() => {
    initFeedback()
    void (async () => {
      const [{ data }, all] = await Promise.all([
        supabase.from('seasons').select('*').eq('status', 'active').limit(1),
        loadPlayers(supabase).catch(() => []),
      ])
      setSeason(data?.[0] ?? null)
      setPlayers(all.filter(p => p.is_active))
    })()
  }, [supabase])

  const choose = (on: boolean) => {
    sessionStorage.setItem(MODE_KEY, on ? 'online' : 'bots')
    setOnline(on)
  }

  if (!players) return <div className="flex min-h-[60vh] items-center justify-center text-[#7C7461]">Laden...</div>
  if (!online) return <LocalGo players={players} season={season} onOnline={() => choose(true)} />
  return (
    <div style={testMode ? SCREEN : screen(0)}>
      <OnlineGo players={players} season={season} onBack={() => router.push('/spiel')} onBots={testMode ? () => choose(false) : undefined} />
    </div>
  )
}

type Stats = { key: string; totals: Map<string, TableTotals>; balances: Record<string, number> }

function LocalGo({ players, season, onOnline }: { players: Player[]; season: Season | null; onOnline: () => void }) {
  const router = useRouter()
  const supabase = createClient()
  const go = useLocalGo()
  const { table, view, patch } = go
  const [stats, setStats] = useState<Stats | null>(null)
  const [saved, setSaved] = useState(0)
  const countedRound = useRef<string | null>(null)
  const [panel, setPanel] = useState(false)
  const [between, setBetween] = useState(false)
  const [resultFor, setResultFor] = useState<string | null>(null)
  const [coinRain, setCoinRain] = useState(false)

  const byId = useMemo(() => new Map(players.map(p => [p.id, p])), [players])
  const round = table?.round ?? null
  const ids = round ? round.players.map(p => p.id).join(',') : ''
  const statsKey = `${ids}|${table?.seasonId ?? ''}|${saved}`

  // Win streaks and season balances of the table, reloaded after every saved round.
  useEffect(() => {
    if (!ids || !table?.seasonId) return
    let cancelled = false
    Promise.all([computePlayerTotals(supabase, ids.split(',')), computeSeasonBalances(supabase, table.seasonId)])
      .then(([totals, balances]) => { if (!cancelled) setStats({ key: statsKey, totals, balances }) })
      .catch(() => {})
    return () => { cancelled = true }
  }, [supabase, statsKey, ids, table?.seasonId])

  // The test data was reset while this table was open: carry on in the new season.
  const roundId = round?.id
  const tableSeason = table?.seasonId
  useEffect(() => {
    if (roundId && season && tableSeason !== season.id) patch(roundId, { seasonId: season.id, sessionId: null })
  }, [roundId, season, tableSeason, patch])

  const finished = round?.phase === 'finished' ? round : null
  const { noobSigns, rainClouds } = useSessionMarks(table?.sessionId ?? null, finished ? null : (round?.id ?? null), `${saved}`)

  // Round over: work out streak and milestones from the values before it, then store it.
  const ready = stats?.key === statsKey
  useEffect(() => {
    if (!finished || !table || !ready || !stats || table.seasonId !== season?.id) return
    const rec = toRoundRecord(finished)
    if (!table.outcome) {
      patch(finished.id, { outcome: roundOutcome(rec, stats.totals, stats.balances, id => byId.get(id)?.name ?? '?') })
      return // runs again with the outcome in place, then saves
    }
    let cancelled = false
    saveTestRound(rec, table)
      .then(sessionId => {
        if (cancelled) return
        if (table.sessionId !== sessionId) patch(finished.id, { sessionId }) // runs again, then counts below
        else if (countedRound.current !== finished.id) {
          countedRound.current = finished.id
          setSaved(n => n + 1) // reload balances and streaks including this round
        }
      })
      .catch(e => alert(e instanceof Error ? e.message : 'Runde konnte nicht gespeichert werden'))
    return () => { cancelled = true }
  }, [finished, table, ready, stats, season, byId, patch])

  if (!table || !view || between) {
    return (
      <div style={SCREEN}>
        <GoLobby
          key={between ? 'between' : 'open'}
          players={players}
          seated={between && table ? { me: table.me, bots: table.bots, stake: table.stake } : null}
          hasSeason={!!season}
          options={go.options}
          setOptions={go.setOptions}
          onBack={() => {
            if (between) {
              setBetween(false)
              go.leave()
            } else router.push('/spiel')
          }}
          onOnline={between ? undefined : onOnline}
          onStart={cfg => {
            setResultFor(null)
            if (between) {
              setBetween(false)
              go.nextRound(cfg)
            } else if (season) go.open({ ...cfg, seasonId: season.id })
          }}
        />
      </div>
    )
  }

  const closeResult = () => {
    setResultFor(null)
    setCoinRain(false)
  }
  const showResult = !!finished && !!table.outcome && resultFor === finished.id
  const resultPlayers: RoundPlayer[] = finished
    ? toRoundRecord(finished).players.map(p => ({ ...p, id: p.player_id, round_id: finished.id, player: byId.get(p.player_id) }))
    : []

  return (
    <div style={SCREEN} className="relative">
      <GoGame
        view={view}
        players={byId}
        bots={new Set(table.bots)}
        roundNo={table.roundNo}
        onAct={go.act}
        onNext={() => {
          if (!finished) return go.nextHand()
          setResultFor(finished.id)
          feedbackWinner({ firstBlood: table.roundNo === 1 })
          if (animationsEnabled()) setCoinRain(true)
        }}
        onLeave={() => {
          if (finished || confirm('Tisch verlassen? Die laufende Runde wird nicht gewertet.')) {
            go.leave()
            closeResult()
          }
        }}
        onSkip={go.autoplay ? undefined : () => go.setAutoplay(true)}
        rushed={go.autoplay}
        onPause={go.setPaused}
        paused={go.paused}
        resultOpen={showResult}
        winStreaks={stats ? new Map([...stats.totals].map(([id, t]) => [id, t.streak])) : undefined}
        noobSigns={noobSigns}
        rainClouds={rainClouds}
        tools={
          <button onClick={() => setPanel(true)} aria-label="Testpanel öffnen" className="h-9 w-9 rounded-full border border-[#5B3F99]/40 bg-[#5B3F99]/10 text-base">🧪</button>
        }
      />

      {table.hint && !finished && (
        <button
          onClick={go.clearHint}
          className="absolute inset-x-3 top-12 z-[44] rounded-xl bg-[#5B3F99] px-3 py-2 text-left text-xs font-medium leading-snug text-white shadow-lg"
        >
          🧪 {table.hint} <span className="opacity-70">(Antippen zum Schließen)</span>
        </button>
      )}

      {panel && (
        <GoTestPanel
          options={go.options}
          setOptions={go.setOptions}
          autoplay={go.autoplay}
          setAutoplay={go.setAutoplay}
          running={!finished}
          onScenario={s => {
            const pool = [...table.bots, ...players.map(p => p.id).filter(id => id !== table.me && !table.bots.includes(id))]
            closeResult()
            go.playScenario(s, pool.slice(0, s.players - 1))
          }}
          onClose={() => setPanel(false)}
        />
      )}

      {showResult && (
        <RoundResultModal
          winnerId={finished.winner!}
          winnerStreak={table.outcome!.winnerStreak}
          players={resultPlayers}
          sessionBalances={stats?.balances ?? {}}
          firstBlood={table.roundNo === 1}
          storm={stormFor(possibleWin(finished.stake, finished.players.length))}
          milestones={table.outcome!.milestones}
          playersLabel="👥 Bots & Einsatz"
          endLabel="🚪 Tisch verlassen"
          onNewRound={() => {
            closeResult()
            go.nextRound()
          }}
          onManagePlayers={() => {
            setCoinRain(false)
            setBetween(true)
          }}
          onEndSession={() => {
            closeResult()
            go.leave()
          }}
        />
      )}
      {coinRain && <CoinRain onDone={() => setCoinRain(false)} />}
    </div>
  )
}
