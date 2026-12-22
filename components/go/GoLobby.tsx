'use client'

import { useState } from 'react'
import PlayerAvatar from '@/components/ui/PlayerAvatar'
import type { GoOptions } from '@/hooks/useLocalGo'
import { possibleWin } from '@/lib/effects'
import { STAKE_OPTIONS } from '@/lib/game-logic'
import { MAX_PLAYERS } from '@/lib/go/rules'
import type { Player } from '@/types/database'
import { BotOptions } from './GoTestPanel'

const ME_KEY = 'schnauz_go_me'
const DEFAULT_BOTS = 3

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

type Props = {
  players: Player[]
  /** Set between rounds: my place at the table stays, bots and stake may change. */
  seated: { me: string; bots: string[]; stake: number } | null
  hasSeason: boolean
  options: GoOptions
  setOptions: (o: Partial<GoOptions>) => void
  onStart: (cfg: { me: string; bots: string[]; stake: number }) => void
  onBack: () => void
}

export default function GoLobby({ players, seated, hasSeason, options, setOptions, onStart, onBack }: Props) {
  const [me, setMe] = useState<string | null>(() => {
    if (seated) return seated.me
    const last = stored(ME_KEY)
    return players.some(p => p.id === last) ? last : null
  })
  const [botCount, setBotCount] = useState(seated?.bots.length ?? DEFAULT_BOTS)
  const base = parseInt(stored('schnauz_default_stake') ?? '') || 3
  const [stake, setStake] = useState(seated?.stake ?? base)

  const others = players.filter(p => p.id !== me)
  const maxBots = Math.min(MAX_PLAYERS - 1, others.length)
  const count = Math.min(botCount, maxBots)
  // Keep the bots already seated, fill up or drop from the end.
  const kept = (seated?.bots ?? []).filter(id => others.some(p => p.id === id))
  const bots = [...kept, ...others.map(p => p.id).filter(id => !kept.includes(id))].slice(0, count)

  function start() {
    if (!me) return
    try {
      localStorage.setItem(ME_KEY, me)
    } catch {
      /* not remembered */
    }
    onStart({ me, bots, stake })
  }

  return (
    <div className="mx-auto flex h-full w-full max-w-md flex-col px-4 pt-2 pb-3">
      <div className="flex shrink-0 items-center gap-1">
        <button onClick={onBack} aria-label="Zurück" className="h-10 w-10 text-2xl text-[#23201A]">‹</button>
        <h1 className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight text-[#23201A]">
          Schnauz <span className="text-[#2E6B3A]">Go</span>
        </h1>
        <span className="ml-auto rounded-full bg-[#5B3F99]/10 px-2.5 py-1 text-xs font-semibold text-[#5B3F99]">gegen Bots</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <p className="mt-2 mb-1.5 text-sm font-semibold text-[#23201A]">{seated ? 'Am Tisch' : 'Wer bist du?'}</p>
        <div className="grid grid-cols-5 gap-x-1 gap-y-1">
          {players.map(p => {
            const isMe = p.id === me
            const isBot = !!me && bots.includes(p.id)
            return (
              <button
                key={p.id}
                onClick={() => setMe(p.id)}
                disabled={!!seated}
                aria-pressed={isMe}
                className={`flex flex-col items-center gap-0.5 rounded-xl py-1 transition-opacity ${isMe ? 'bg-[#2E6B3A]/12 ring-2 ring-[#2E6B3A]' : ''} ${me && !isMe && !isBot ? 'opacity-45' : ''}`}
              >
                <span className="relative">
                  <PlayerAvatar name={p.name} avatarUrl={p.avatar_url} size={42} />
                  {(isMe || isBot) && (
                    <span className={`absolute -right-2.5 -top-0.5 rounded-full px-1.5 text-[10px] font-bold leading-4 text-white ${isMe ? 'bg-[#2E6B3A]' : 'bg-[#5B3F99]'}`}>
                      {isMe ? 'Du' : 'Bot'}
                    </span>
                  )}
                </span>
                <span className="w-full truncate px-0.5 text-center text-[11px] font-medium text-[#23201A]">{p.name}</span>
              </button>
            )
          })}
        </div>

        <div className="mt-3 flex items-center justify-between rounded-xl border border-[#E4D9BF] bg-[#FFFDF7] px-3 py-1.5">
          <span className="text-sm font-semibold text-[#23201A]">Bots am Tisch</span>
          <div className="flex items-center gap-1">
            <button onClick={() => setBotCount(count - 1)} disabled={count <= 1} aria-label="Ein Bot weniger" className="h-10 w-10 rounded-full text-xl font-bold text-[#2E6B3A] disabled:opacity-30">−</button>
            <span className="w-6 text-center text-lg font-bold tabular-nums text-[#23201A]" aria-live="polite">{count}</span>
            <button onClick={() => setBotCount(count + 1)} disabled={count >= maxBots} aria-label="Ein Bot mehr" className="h-10 w-10 rounded-full text-xl font-bold text-[#2E6B3A] disabled:opacity-30">+</button>
          </div>
        </div>
        <div className="mt-2.5"><BotOptions options={options} setOptions={setOptions} /></div>

        <p className="mt-3 mb-1 text-xs font-medium text-[#7C7461]">Einsatz</p>
        <div className="grid grid-cols-7 gap-1.5">
          {STAKE_OPTIONS.map(o => {
            const v = base * o.multiplier
            return (
              <button key={v} onClick={() => setStake(v)} aria-pressed={stake === v} className={`min-h-10 rounded-lg border text-[13px] font-semibold ${stake === v ? 'border-[#2E6B3A] bg-[#2E6B3A] text-white' : 'border-[#E4D9BF] bg-[#FFFDF7] text-[#23201A]'}`}>
                {v} €
              </button>
            )
          })}
        </div>
      </div>

      {!hasSeason && <p className="mt-2 shrink-0 text-center text-sm text-[#C8443B]">Keine aktive Season. Lege zuerst unter „Seasons“ eine an.</p>}
      <button
        onClick={start}
        disabled={!me || !hasSeason || count < 1}
        className="mt-3 min-h-14 w-full shrink-0 rounded-2xl bg-[#2E6B3A] text-base font-semibold text-white disabled:opacity-40"
      >
        {!me ? 'Wähle dein Profil' : `▶ Runde starten · ${possibleWin(stake, count + 1)} € zu gewinnen`}
      </button>
    </div>
  )
}
