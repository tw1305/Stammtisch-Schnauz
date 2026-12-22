'use client'

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import { formatBalance, getBalanceColor } from '@/lib/game-logic'
import { computePlayerStats, deriveBadges, computeSeasonAchievements, computeScopeSummary, compareSeasonsDesc, type StatsMode } from '@/lib/stats'
import BalanceSparkline from '@/components/ui/BalanceSparkline'
import AchievementsInfoModal from '@/components/ui/AchievementsInfoModal'
import type { Season, PlayerStats, Badge, AchievementTally, ScopeSummary } from '@/types/database'

const SORTS: { key: string; label: string; get: (s: PlayerStats) => number }[] = [
  { key: 'balance', label: 'Gesamtbilanz', get: s => s.total_balance },
  { key: 'wins', label: 'Siege', get: s => s.wins },
  { key: 'winrate', label: 'Win-Rate', get: s => s.win_rate },
  { key: 'played', label: 'Gespielte Runden', get: s => s.rounds_played },
  { key: 'first', label: 'Erste Ausscheidungen', get: s => s.first_eliminations },
  { key: 'revived', label: 'Wiederbelebt', get: s => s.revivals },
  { key: 'given', label: 'Andere belebt', get: s => s.revives_given },
  { key: 'finals', label: 'Finalteilnahmen', get: s => s.final_appearances },
  { key: 'hotstreak', label: 'Hot Streak', get: s => s.longest_streak },
  { key: 'fires', label: 'Feuer', get: s => s.fires },
  { key: 'firstblood', label: 'First Blood', get: s => s.first_bloods },
  { key: 'comeback', label: 'Aus dem Jenseits', get: s => s.comebacks },
]

const MODES: { key: StatsMode; label: string }[] = [
  { key: 'all', label: 'Alle' },
  { key: 'offline', label: 'Am Tisch' },
  { key: 'online', label: 'Online' },
]

/** Achievement icons shown inline in a collapsed row before collapsing into "+X". */
const MAX_INLINE_BADGES = 4

/**
 * Results already computed during this visit (per season / "all" and filter), so switching
 * back is instant while a fresh copy loads in the background. Outside the
 * component, so they survive switching tabs.
 */
const resultCache = new Map<string, { stats: PlayerStats[]; scope: ScopeSummary }>()
const pageCache = new Map<'seasons', { list: Season[]; initial: string }>()
const tallyCache = new Map<StatsMode, Record<string, AchievementTally[]>>()
const scopeKey = (seasonId: string, mode: StatsMode) => `${seasonId}|${mode}`

function rankColor(i: number): string {
  if (i === 0) return '#D4AF37'
  if (i === 1) return '#9CA3AA'
  if (i === 2) return '#B87333'
  return '#2E6B3A'
}

export default function StatistikenPage() {
  const supabase = createClient()
  const [seasons, setSeasons] = useState<Season[]>(() => pageCache.get('seasons')?.list ?? [])
  // null until the seasons are known, so the page doesn't first compute "Alle Seasons" for nothing.
  const [selectedSeasonId, setSelectedSeasonId] = useState<string | null>(() => pageCache.get('seasons')?.initial ?? null)
  const [sortKey, setSortKey] = useState<string>('balance')
  const first = pageCache.get('seasons')?.initial
  const cachedFirst = first ? resultCache.get(scopeKey(first, 'all')) : undefined
  const [mode, setMode] = useState<StatsMode>('all')
  const [stats, setStats] = useState<PlayerStats[]>(() => cachedFirst?.stats ?? [])
  const [loading, setLoading] = useState(() => !cachedFirst)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [tally, setTally] = useState<Record<string, AchievementTally[]>>(() => tallyCache.get('all') ?? {})
  const [showInfo, setShowInfo] = useState(false)
  const [scope, setScope] = useState<ScopeSummary | null>(() => cachedFirst?.scope ?? null)

  function toggle(id: string) {
    setExpanded(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  useEffect(() => { loadSeasons() }, [])
  // What is selected right now, so an answer for an earlier selection isn't shown.
  const wantedRef = useRef('')
  useEffect(() => { loadTally(mode) }, [mode])
  useEffect(() => { if (selectedSeasonId) loadStats(selectedSeasonId, mode) }, [selectedSeasonId, mode])

  async function loadSeasons() {
    // Oldest → newest, so the dropdown reads "Alle Seasons" then chronological.
    const { data } = await supabase.from('seasons').select('*')
    const list = (data || []).sort(compareSeasonsDesc).reverse()
    // Default to the currently active season when there is one.
    const initial = list.find(s => s.status === 'active')?.id ?? 'all'
    pageCache.set('seasons', { list, initial })
    setSeasons(list)
    setSelectedSeasonId(cur => cur ?? initial)
  }

  const modeRef = useRef(mode)
  async function loadTally(m: StatsMode) {
    modeRef.current = m
    setTally(tallyCache.get(m) ?? {})
    const result = await computeSeasonAchievements(supabase, m)
    tallyCache.set(m, result)
    if (modeRef.current === m) setTally(result)
  }

  async function loadStats(seasonId: string, m: StatsMode) {
    // Show what we already have for this selection right away (never the previous one's numbers).
    const key = scopeKey(seasonId, m)
    wantedRef.current = key
    const cached = resultCache.get(key)
    setStats(cached?.stats ?? [])
    setScope(cached?.scope ?? null)
    setLoading(!cached)
    const [result, summary] = await Promise.all([
      computePlayerStats(supabase, { seasonId, mode: m }),
      computeScopeSummary(supabase, seasonId, m),
    ])
    resultCache.set(key, { stats: result, scope: summary })
    // Ignore a stale response if the selection changed while loading.
    if (wantedRef.current !== key) return
    setStats(result)
    setScope(summary)
    setLoading(false)
  }

  const sortGet = SORTS.find(x => x.key === sortKey)!.get
  const sorted = [...stats].sort((a, b) => sortGet(b) - sortGet(a) || b.total_balance - a.total_balance)
  const badges = deriveBadges(stats)
  const isAll = selectedSeasonId === 'all'

  return (
    <div className="flex flex-col max-w-md mx-auto w-full">
      {/* Header */}
      <div className="px-4 pt-5 pb-3">
        <div className="flex items-center justify-between mb-2.5">
          <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold text-[#23201A] tracking-tight">
            Statistiken
          </h1>
          <button
            onClick={() => setShowInfo(true)}
            aria-label="Achievements erklären"
            className="w-9 h-9 flex items-center justify-center rounded-full bg-[#FBF6EA] border border-[#E4D9BF] text-lg hover:bg-[#FFFDF7] transition-colors shrink-0"
          >
            🏅
          </button>
        </div>
        <div className="flex gap-2">
          <select
            value={selectedSeasonId ?? ''}
            onChange={e => setSelectedSeasonId(e.target.value)}
            className="flex-1 min-w-0 bg-[#FBF6EA] border border-[#E4D9BF] rounded-xl px-3 py-2 text-[#23201A] text-sm outline-none focus:border-[#2E6B3A]"
          >
            <option value="all">Alle Seasons</option>
            {seasons.map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
          <select
            value={sortKey}
            onChange={e => setSortKey(e.target.value)}
            className="flex-1 min-w-0 bg-[#FBF6EA] border border-[#E4D9BF] rounded-xl px-3 py-2 text-[#23201A] text-sm outline-none focus:border-[#2E6B3A]"
            aria-label="Sortieren nach"
          >
            {SORTS.map(o => (
              <option key={o.key} value={o.key}>Sortieren: {o.label}</option>
            ))}
          </select>
        </div>

        <div className="mt-2 grid grid-cols-3 rounded-xl border border-[#E4D9BF] bg-[#FBF6EA] p-0.5" role="group" aria-label="Welche Runden zählen">
          {MODES.map(m => (
            <button
              key={m.key}
              onClick={() => setMode(m.key)}
              aria-pressed={mode === m.key}
              className={`min-h-9 rounded-[10px] text-sm font-semibold transition-colors ${mode === m.key ? 'bg-[#2E6B3A] text-white' : 'text-[#5F5746]'}`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Key figures for the selected scope */}
        {scope && (
          <div className="mt-3 grid grid-cols-5 bg-[#FBF6EA] border border-[#E4D9BF] rounded-xl divide-x divide-[#E4D9BF]">
            <KeyFigure label="Sessions" value={scope.sessions} />
            <KeyFigure label="Runden" value={scope.rounds} />
            <KeyFigure label="Ø Einsatz" value={`${scope.avg_stake.toLocaleString('de-DE')} €`} />
            <KeyFigure label="Ø Spieler" value={scope.avg_players.toLocaleString('de-DE')} />
            <KeyFigure label="Feuer" value={scope.fires} icon="🔥" />
          </div>
        )}
      </div>

      {/* Stats */}
      <div className="px-4 pt-1 pb-4 space-y-1.5">
        {loading ? (
          <div className="text-center text-[#7C7461] py-10">Laden...</div>
        ) : sorted.length === 0 ? (
          <div className="text-center text-[#7C7461] py-10">
            {mode === 'online' ? 'Hier gibt es noch keine Online-Runden.' : 'Noch keine Statistiken vorhanden.'}
          </div>
        ) : (
          sorted.map((s, i) => {
            const isOpen = expanded.has(s.player.id)
            const medal = rankColor(i)
            const isPodium = i < 3
            const playerBadges = badges[s.player.id] ?? []
            const playerAch = tally[s.player.id] ?? []
            return (
              <div
                key={s.player.id}
                className="bg-[#FBF6EA] rounded-xl border overflow-hidden"
                style={{ borderColor: isPodium ? medal : '#E4D9BF' }}
              >
                <button
                  onClick={() => toggle(s.player.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors ${
                    isOpen ? 'bg-[#FFFDF7]' : 'hover:bg-[#FFFDF7]/60'
                  }`}
                >
                  <div
                    className="w-7 h-7 rounded-full flex items-center justify-center text-white text-[11px] font-bold shrink-0"
                    style={{ backgroundColor: medal, boxShadow: isPodium ? `0 0 0 2px ${medal}33` : undefined }}
                  >
                    {i + 1}
                  </div>
                  {/* Name always gets its own line; achievements sit below it and
                      collapse into "+X" so they can never push the name out. */}
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="font-semibold text-[15px] text-[#23201A] truncate leading-tight">{s.player.name}</span>
                    {(isAll ? playerAch.length : playerBadges.length) > 0 && (
                      <span className="flex items-center gap-1 leading-none mt-0.5 min-w-0 overflow-hidden whitespace-nowrap">
                        {isAll
                          ? playerAch.slice(0, MAX_INLINE_BADGES).map(a => (
                              <span key={a.label} className="inline-flex items-center gap-px" title={a.label}>
                                <span className="text-xs">{a.icon}</span>
                                <span className="text-[10px] font-semibold text-[#7C7461]">{a.value ?? a.count}</span>
                              </span>
                            ))
                          : playerBadges.slice(0, MAX_INLINE_BADGES).map(b => (
                              <span key={b.label} className="text-xs" title={b.label}>{b.icon}</span>
                            ))}
                        {(isAll ? playerAch.length : playerBadges.length) > MAX_INLINE_BADGES && (
                          <span className="text-[10px] font-semibold text-[#7C7461]">
                            +{(isAll ? playerAch.length : playerBadges.length) - MAX_INLINE_BADGES}
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                  <span className={`shrink-0 font-bold text-base tabular-nums ${getBalanceColor(s.total_balance)}`}>
                    {formatBalance(s.total_balance)}
                  </span>
                  <span className={`text-[#7C7461] text-xs shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}>
                    ⌄
                  </span>
                </button>

                {isOpen && (
                  <div className="border-t border-[#E4D9BF] animate-fade-in">
                    <div className="grid grid-cols-3 divide-x divide-[#E4D9BF]">
                      <StatCell icon="🏆" label="Siege" value={s.wins} />
                      <StatCell icon="🎯" label="Runden" value={s.rounds_played} />
                      <StatCell icon="📈" label="Win-Rate" value={`${Math.round(s.win_rate * 100)}%`} />
                    </div>
                    <div className="grid grid-cols-3 divide-x divide-[#E4D9BF] border-t border-[#E4D9BF]">
                      <StatCell icon="💀" label="1. Aus" value={s.first_eliminations} />
                      <StatCell icon="⚔️" label="Finals" value={s.final_appearances} />
                      <StatCell icon="🔥" label="Feuer" value={s.fires} />
                    </div>
                    <div className="grid grid-cols-3 divide-x divide-[#E4D9BF] border-t border-[#E4D9BF]">
                      <StatCell icon="💉" label="Wiederbelebt" value={s.revivals} />
                      <StatCell icon="🤝" label="Belebt" value={s.revives_given} />
                      <StatCell icon="☄️" label="Hot Streak" value={s.longest_streak} />
                    </div>
                    <div className="grid grid-cols-2 divide-x divide-[#E4D9BF] border-t border-[#E4D9BF]">
                      <StatCell icon="🩸" label="First Blood" value={s.first_bloods} />
                      <StatCell icon="👻" label="Aus dem Jenseits" value={s.comebacks} />
                    </div>

                    {/* Achievements */}
                    {(isAll ? playerAch.length > 0 : playerBadges.length > 0) && (
                      <div className="border-t border-[#E4D9BF] px-4 py-3 flex flex-wrap gap-1.5">
                        {isAll
                          ? playerAch.map(a => <BadgeChip key={a.label} badge={a} count={a.count} />)
                          : playerBadges.map(b => <BadgeChip key={b.label} badge={b} />)}
                      </div>
                    )}

                    {/* Balance history */}
                    <div className="border-t border-[#E4D9BF] px-4 py-3">
                      <p className="text-[#7C7461] text-[10px] uppercase tracking-wider mb-1 font-medium">Saldo-Verlauf</p>
                      <BalanceSparkline history={s.balance_history} />
                    </div>

                    <Link
                      href={`/spieler/${s.player.id}`}
                      className="border-t border-[#E4D9BF] flex items-center justify-center gap-1 py-3 text-[#2E6B3A] text-sm font-semibold hover:bg-[#FFFDF7] transition-colors"
                    >
                      Profil & Head-to-Head ansehen →
                    </Link>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      {showInfo && <AchievementsInfoModal onClose={() => setShowInfo(false)} />}
    </div>
  )
}

function BadgeChip({ badge, count }: { badge: Badge; count?: number }) {
  return (
    <span
      title={badge.desc}
      className="inline-flex items-center gap-1 bg-[#FFFDF7] border border-[#E4D9BF] rounded-full px-2.5 py-1 text-xs text-[#23201A]"
    >
      <span>{badge.icon}</span>
      <span className="font-medium">{badge.label}</span>
      {badge.value != null
        ? <span className="font-bold text-[#2E6B3A]">{badge.value} am Stück</span>
        : count != null && <span className="font-bold text-[#2E6B3A]">×{count}</span>}
    </span>
  )
}

function KeyFigure({ label, value, icon }: { label: string; value: number | string; icon?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-2 px-0.5 min-w-0">
      <span className="text-[15px] font-bold text-[#23201A] tabular-nums leading-tight whitespace-nowrap">
        {icon && <span className="text-xs mr-0.5">{icon}</span>}
        {value}
      </span>
      <span className="text-[10px] text-[#7C7461] leading-tight truncate max-w-full">{label}</span>
    </div>
  )
}

function StatCell({
  icon,
  label,
  value,
  highlight,
}: {
  icon: string
  label: string
  value: number | string
  highlight?: boolean
}) {
  return (
    <div className="flex flex-col items-center justify-center py-3 gap-0.5">
      <span className="text-base">{icon}</span>
      <span className={`text-lg font-bold ${highlight ? 'text-[#2E6B3A]' : 'text-[#23201A]'}`}>
        {value}
      </span>
      <span className="text-[10px] text-[#7C7461]">{label}</span>
    </div>
  )
}
