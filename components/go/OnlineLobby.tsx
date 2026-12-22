'use client'

import { useState } from 'react'
import PlayerAvatar from '@/components/ui/PlayerAvatar'
import type { ServerGo } from '@/hooks/useServerGo'
import { possibleWin } from '@/lib/effects'
import { STAKE_OPTIONS } from '@/lib/game-logic'
import type { CommandInput, TableView } from '@/lib/go/api'
import { SEATS } from '@/lib/go/config'
import type { Player } from '@/types/database'
import { LobbyHeader } from './LobbyHeader'
import PinDialog from './PinDialog'

type Props = {
  go: ServerGo
  /** Sends a command and shows what went wrong. */
  send: (c: CommandInput) => void
  players: Player[]
  onBack: () => void
  /** Switch to the bot table; only in test mode. */
  onBots?: () => void
  /** Opens the chat; shown to those who sit at the table. */
  chat: React.ReactNode
}

const baseStake = () => {
  try {
    return parseInt(localStorage.getItem('schnauz_default_stake') ?? '') || 3
  } catch {
    return 3
  }
}

function Stakes({ value, onPick }: { value: number; onPick: (v: number) => void }) {
  const [base] = useState(baseStake)
  return (
    <div className="grid grid-cols-7 gap-1.5">
      {STAKE_OPTIONS.map(o => {
        const v = base * o.multiplier
        return (
          <button key={v} onClick={() => onPick(v)} aria-pressed={value === v} className={`min-h-10 rounded-lg border text-[13px] font-semibold ${value === v ? 'border-[#2E6B3A] bg-[#2E6B3A] text-white' : 'border-[#E4D9BF] bg-[#FFFDF7] text-[#23201A]'}`}>
            {v} €
          </button>
        )
      })}
    </div>
  )
}

const MAIN = 'min-h-14 w-full rounded-2xl bg-[#2E6B3A] text-base font-semibold text-white disabled:opacity-40'
const SIDE = 'min-h-11 flex-1 rounded-xl border border-[#E4D9BF] bg-[#FFFDF7] px-2 text-sm font-semibold text-[#23201A] disabled:opacity-40'

/** Between the rounds: log in, open a table or sit down, start. */
export default function OnlineLobby({ go, send, players, onBack, onBots, chat }: Props) {
  const { table, me, sending } = go
  const [asked, setAsked] = useState<Player | null>(null)
  const [stake, setStake] = useState(baseStake)
  const mine = players.find(p => p.id === me)

  return (
    <div className="mx-auto flex h-full w-full max-w-md flex-col px-4 pt-2 pb-3">
      <LobbyHeader mode="online" onBack={onBack} onSwitch={onBots} />

      {!me ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <p className="mt-2 mb-1.5 text-sm font-semibold text-[#23201A]">Wer bist du?</p>
          <div className="grid grid-cols-4 gap-1">
            {players.map(p => (
              <button key={p.id} onClick={() => setAsked(p)} className="flex flex-col items-center gap-0.5 rounded-xl py-1.5 active:bg-[#2E6B3A]/10">
                <PlayerAvatar name={p.name} avatarUrl={p.avatar_url} size={50} />
                <span className="w-full truncate px-0.5 text-center text-xs font-medium text-[#23201A]">{p.name}</span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="mt-2 flex shrink-0 items-center gap-2.5 rounded-xl border border-[#E4D9BF] bg-[#FFFDF7] px-3 py-1.5">
            {mine && <PlayerAvatar name={mine.name} avatarUrl={mine.avatar_url} size={34} />}
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#23201A]">{mine?.name ?? '?'}</span>
            {table?.seats.some(s => s.playerId === me) && chat}
            <button onClick={go.logout} className="min-h-10 px-2 text-sm font-medium text-[#5F5746] underline">Wechseln</button>
          </div>
          {table
            ? <Seats table={table} me={me} players={players} sending={sending} send={send} />
            : (
              <>
                <div className="flex-1">
                  <p className="mt-6 text-center font-[family-name:var(--font-display)] text-xl font-bold text-[#23201A]">Gerade ist kein Tisch offen</p>
                  <p className="mt-1 mb-6 text-center text-sm text-[#5F5746]">Mach einen auf, die anderen setzen sich dann dazu.</p>
                  <p className="mb-1 text-xs font-medium text-[#7C7461]">Einsatz</p>
                  <Stakes value={stake} onPick={setStake} />
                </div>
                <button disabled={sending} onClick={() => send({ cmd: 'open', stake })} className={MAIN}>Tisch öffnen</button>
              </>
            )}
        </>
      )}
      {asked && <PinDialog player={asked} login={go.login} onClose={() => setAsked(null)} />}
    </div>
  )
}

function Seats({ table, me, players, sending, send }: { table: TableView; me: string; players: Player[]; sending: boolean; send: Props['send'] }) {
  const name = (id: string) => players.find(p => p.id === id)?.name ?? '?'
  const seated = table.seats.some(s => s.playerId === me)
  const host = table.host === me
  const there = table.seats.filter(s => s.online).length
  const hasBots = table.seats.some(s => s.isBot)
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <p className="mt-3 mb-1.5 text-sm font-semibold text-[#23201A]">
          {seated ? 'Am Tisch' : 'Such dir einen Platz aus'} <span className="font-normal text-[#7C7461]">· gespielt wird im Uhrzeigersinn</span>
        </p>
        <div className="grid grid-cols-4 gap-1.5">
          {Array.from({ length: SEATS }, (_, i) => {
            const s = table.seats.find(x => x.seat === i)
            const p = s && players.find(x => x.id === s.playerId)
            const free = !s || s.isBot
            return (
              <div key={i} className={`relative rounded-xl border ${s ? 'border-[#E4D9BF] bg-[#FFFDF7]' : 'border-dashed border-[#CDBE9C]'}`}>
                <button
                  disabled={!free || sending}
                  onClick={() => send({ cmd: 'sit', seat: i })}
                  aria-label={s ? `Platz ${i + 1}: ${name(s.playerId)}` : `Platz ${i + 1} ist frei`}
                  className="flex h-[86px] w-full flex-col items-center justify-center gap-1"
                >
                  {s && p ? (
                    <>
                      <span className={s.online ? '' : 'opacity-40'}><PlayerAvatar name={p.name} avatarUrl={p.avatar_url} size={46} /></span>
                      <span className="w-full truncate px-1 text-center text-xs font-semibold text-[#23201A]">{s.playerId === me ? 'Du' : p.name}</span>
                    </>
                  ) : (
                    <>
                      <span className="text-2xl leading-none text-[#2E6B3A]">+</span>
                      <span className="text-xs font-medium text-[#5F5746]">frei</span>
                    </>
                  )}
                </button>
                {s?.playerId === table.host && <span className="absolute left-1 top-0.5 text-sm" title="Führt den Tisch" role="img" aria-label="Führt den Tisch">👑</span>}
                {s && !s.online && <span className="absolute right-1 top-0.5 text-sm" title="Gerade nicht da" role="img" aria-label="Gerade nicht da">💤</span>}
                {s?.isBot && (
                  <button onClick={() => send({ cmd: 'removeBot', playerId: s.playerId })} disabled={!seated || sending} aria-label={`Bot ${name(s.playerId)} wegschicken`} className="absolute right-0 top-0 rounded-bl-lg rounded-tr-xl bg-[#5B3F99] px-1.5 py-1 text-[10px] font-bold leading-none text-white">
                    Bot ✕
                  </button>
                )}
              </div>
            )
          })}
        </div>

        {seated && table.isTest && (
          <div className="mt-2 flex gap-2">
            <button disabled={sending || table.seats.length >= SEATS} onClick={() => send({ cmd: 'addBot' })} className={SIDE}>🤖 Bot dazu</button>
            {hasBots && (
              <button disabled={sending} onClick={() => send({ cmd: 'level', level: table.level === 'normal' ? 'einfach' : 'normal' })} className={SIDE}>
                Bots: {table.level === 'normal' ? 'Normal' : 'Einfach'}
              </button>
            )}
          </div>
        )}

        <p className="mt-3 mb-1 text-xs font-medium text-[#7C7461]">Einsatz{host ? '' : `: ${table.stake} €`}</p>
        {host && <Stakes value={table.stake} onPick={v => send({ cmd: 'stake', stake: v })} />}
      </div>

      {seated && (
        <div className="mt-2 flex shrink-0 gap-2">
          <button disabled={sending} onClick={() => send({ cmd: 'leave' })} className={SIDE}>Aufstehen</button>
          {table.isTest && <button disabled={sending} onClick={() => confirm('Test-Tisch für alle schließen?') && send({ cmd: 'close' })} className={SIDE}>Tisch schließen</button>}
        </div>
      )}
      <button disabled={!seated || !host || there < 2 || sending} onClick={() => send({ cmd: 'start' })} className={`mt-2 shrink-0 ${MAIN}`}>
        {!seated ? 'Tippe auf einen freien Platz'
          : there < 2 ? 'Warten auf Mitspieler …'
            : host ? `▶ Runde starten · ${possibleWin(table.stake, there)} € zu gewinnen`
              : `${name(table.host)} startet die Runde`}
      </button>
    </>
  )
}
