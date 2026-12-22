'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import PlayerAvatar from '@/components/ui/PlayerAvatar'
import { PlayerEffect, type GameEffect } from '@/components/ui/GameEffects'
import { FinalDuel, NoobSign, RainCloud, type NoobSignState } from '@/components/ui/RoundEffects'
import { ACTIVE_BG, ACTIVE_SEATS, activeSizingFor, layoutActive } from '@/lib/table-scene'
import { AWAY_TURN_MS, START_LIVES, TURN_MS } from '@/lib/go/rules'
import { cardName } from '@/lib/go/cards'
import { toMove } from '@/lib/go/engine'
import type { PlayerView, RoundView } from '@/lib/go/view'
import type { Player } from '@/types/database'
import PlayingCard from './PlayingCard'

/** Index of the front stump in ACTIVE_SEATS: that's where I sit. */
const MY_SEAT = 5
/** Centre of the open cards: front half of the wooden table, clear of the bottles (% of the image). */
const MIDDLE = { left: 50.3, top: 60.8 }

type Props = {
  view: RoundView
  players: Map<string, Player>
  bots: Set<string>
  selectedMid: number | null
  /** Middle cards may be tapped. */
  canPick: boolean
  onPickMid: (i: number) => void
  bubbles: Record<string, { id: number; text: React.ReactNode }>
  /** Players who have just lost a life (key changes per hand). */
  lifeLost: { key: string; ids: string[] } | null
  effects: GameEffect[]
  duel: boolean
  winStreaks?: Map<string, number>
  noobSigns?: Map<string, NoobSignState>
  rainClouds?: Set<string>
}

/** Ring around the portrait that empties until the deadline. */
function ClockRing({ deadline, total, size }: { deadline: number; total: number; size: number }) {
  const ref = useRef<SVGCircleElement>(null)
  useEffect(() => {
    const left = Math.max(0, deadline - Date.now())
    const anim = ref.current?.animate(
      [{ strokeDashoffset: String(1 - Math.min(1, left / total)) }, { strokeDashoffset: '1' }],
      { duration: left, fill: 'forwards' }
    )
    return () => anim?.cancel()
  }, [deadline, total])
  const box = size + 14
  return (
    <svg className="absolute pointer-events-none -rotate-90" style={{ left: -7, top: -7, width: box, height: box }} viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="46" fill="none" stroke="rgba(20,12,4,0.55)" strokeWidth="8" />
      <circle ref={ref} cx="50" cy="50" r="46" fill="none" stroke="#FFD24A" strokeWidth="7" strokeLinecap="round" pathLength={1} strokeDasharray="1" />
    </svg>
  )
}

export function Lives({ p, size = 8 }: { p: Pick<PlayerView, 'lives' | 'out'>; size?: number }) {
  if (p.out) return <span className="text-[10px] font-semibold text-[#7C7461] leading-none">raus</span>
  if (p.lives === 0) return <span className="text-[10px] font-bold text-[#1D6FA5] leading-none whitespace-nowrap">🌊 schwimmt</span>
  return (
    <span className="flex gap-[3px]" role="img" aria-label={`${p.lives} Leben`}>
      {Array.from({ length: START_LIVES }, (_, i) => (
        <span
          key={i}
          className="rounded-full"
          style={{ width: size, height: size, background: i < p.lives ? '#C8443B' : 'transparent', boxShadow: `inset 0 0 0 1.5px ${i < p.lives ? '#8E2A22' : '#CDBE9C'}` }}
        />
      ))}
    </span>
  )
}

function Tag({ children, title, style }: { children: React.ReactNode; title: string; style: React.CSSProperties }) {
  return (
    <span
      title={title}
      aria-label={title}
      className="absolute z-20 flex items-center justify-center rounded-full w-5 h-5 text-[10px] font-bold leading-none text-white shadow ring-2 ring-[#F4ECDA]"
      style={style}
    >
      {children}
    </span>
  )
}

export default function GoTable({
  view, players, bots, selectedMid, canPick, onPickMid, bubbles, lifeLost, effects, duel, winStreaks, noobSigns, rainClouds,
}: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return
    const measure = () => {
      const { width, height } = el.getBoundingClientRect()
      setBox(b => (Math.abs(b.w - width) < 1 && Math.abs(b.h - height) < 1 ? b : { w: width, h: height }))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const n = view.players.length
  const mine = Math.max(0, view.players.findIndex(p => p.id === view.me))
  // Everybody sees themselves at the front, the others follow clockwise around the table.
  const seats = view.players.map((_, i) => {
    const k = (i - mine + n) % n
    return ACTIVE_SEATS[(MY_SEAT + Math.floor((k * ACTIVE_SEATS.length) / n)) % ACTIVE_SEATS.length]
  })
  // The cards need the room that bigger portraits would take; from 7 players on, two
  // sit right above each other on each side.
  const sizing = { ...activeSizingFor(Math.max(n, 4)), ...(n >= 7 ? { avatar: 34 } : {}) }
  const layout = box.w > 0 ? layoutActive(box.w, box.h, seats, sizing.avatar, sizing.maxW) : null
  const avatar = layout ? Math.round(sizing.avatar * layout.scale) : 0
  const mover = toMove(view)
  const px = (i: number) => ({ x: (layout!.seats[i].left / 100) * box.w, y: (layout!.seats[i].top / 100) * box.h })
  const active = view.players.map((p, i) => ({ p, i })).filter(x => !x.p.out)
  const cardW = layout ? Math.min(70, Math.max(38, layout.img.w * 0.132)) : 0

  return (
    <div ref={boxRef} className="relative w-full h-full">
      <div className="absolute inset-0 rounded-3xl overflow-hidden border border-[#E4D9BF] shadow-sm bg-[#5E7A3A]">
        {/* Blurred copy fills any space the scene doesn't cover */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={ACTIVE_BG} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover scale-125" style={{ filter: 'blur(18px) saturate(1.1)' }} />
        {layout && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={ACTIVE_BG}
            alt=""
            className="absolute max-w-none"
            style={{
              left: layout.img.left, top: layout.img.top, width: layout.img.w, height: layout.img.h,
              WebkitMaskImage: 'linear-gradient(to right, transparent, #000 4%, #000 96%, transparent)',
              maskImage: 'linear-gradient(to right, transparent, #000 4%, #000 96%, transparent)',
            }}
          />
        )}
      </div>

      {layout && duel && active.length === 2 && (
        <FinalDuel a={px(active[0].i)} b={px(active[1].i)} avatar={avatar} width={box.w} height={box.h} />
      )}

      {/* Open cards */}
      {layout && (
        <div
          className="absolute -translate-x-1/2 -translate-y-1/2 flex z-10"
          style={{
            left: layout.img.left + (MIDDLE.left / 100) * layout.img.w,
            top: layout.img.top + (MIDDLE.top / 100) * layout.img.h,
            gap: cardW * 0.1,
          }}
        >
          {[0, 1, 2].map(i => {
            const card = view.middle[i]
            const picked = selectedMid === i
            return (
              <button
                key={i}
                data-go={`mid-${i}`}
                onClick={() => onPickMid(i)}
                disabled={!card || !canPick}
                aria-pressed={picked}
                aria-label={card ? `Mitte: ${cardName(card)}` : 'Mitte leer'}
                className="relative rounded-[10%/7%] transition-transform duration-150"
                style={{
                  width: cardW, height: cardW * 1.5,
                  transform: picked ? 'translateY(-10%) scale(1.08)' : undefined,
                  boxShadow: picked
                    ? '0 0 0 3px #FFD24A, 0 8px 16px rgba(0,0,0,0.5)'
                    : card ? '0 3px 7px rgba(0,0,0,0.45)' : 'inset 0 0 0 1.5px rgba(255,244,214,0.35)',
                }}
              >
                {card && <span key={card} className="block w-full h-full go-card-in"><PlayingCard card={card} /></span>}
              </button>
            )
          })}
        </div>
      )}

      {/* Players */}
      {layout && view.players.map((p, i) => {
        const player = players.get(p.id)
        const name = player?.name ?? '?'
        const pos = layout.seats[i]
        const isMover = mover === p.id
        const fx = effects.filter(e => e.playerId === p.id)
        const bubble = bubbles[p.id]
        const edge = pos.left > 70 ? 'right' : pos.left < 30 ? 'left' : 'center'
        const lost = lifeLost?.ids.includes(p.id)
        return (
          <div
            key={p.id}
            className="absolute flex flex-col items-center -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${pos.left}%`, top: `${pos.top}%`, zIndex: fx.length || bubble ? 40 : isMover ? 20 : 12 }}
          >
            <div className="relative" data-go={`seat-${p.id}`}>
              {isMover && view.deadline && <ClockRing key={view.deadline} deadline={view.deadline} total={p.away ? AWAY_TURN_MS : TURN_MS} size={avatar} />}
              <PlayerAvatar name={name} avatarUrl={player?.avatar_url} size={avatar} eliminated={p.out} birthday={player?.birthday} winStreak={winStreaks?.get(p.id) ?? 0} />
              {noobSigns?.has(p.id) && <NoobSign size={avatar} state={noobSigns.get(p.id)!} />}
              {rainClouds?.has(p.id) && <RainCloud size={avatar} raised={noobSigns?.has(p.id)} />}
              {view.dealer === p.id && <Tag title="Geber" style={{ left: -5, top: -4, background: '#2E6B3A' }}>G</Tag>}
              {view.knockedBy === p.id && <Tag title="Hat geklopft" style={{ right: -6, top: -4, background: '#B85C1E' }}>✊</Tag>}
              {!view.knockedBy && p.shoves > 0 && !p.out && view.phase === 'turn' && (
                <Tag title="Hat schon geschoben" style={{ right: -6, top: -4, background: '#7C7461' }}>→</Tag>
              )}
              {p.away && !p.out && <Tag title="Abwesend" style={{ left: -5, bottom: 4, background: '#5B6B86' }}>💤</Tag>}
              {bubble && (
                <span
                  key={bubble.id}
                  className="go-bubble absolute bottom-full mb-1 z-30 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-xs font-bold text-[#23201A] shadow-lg"
                  style={edge === 'right' ? { right: 0 } : edge === 'left' ? { left: 0 } : { left: '50%', translate: '-50% 0' }}
                >
                  {bubble.text}
                </span>
              )}
              {lost && (
                <span key={lifeLost!.key} className="go-life absolute inset-x-0 top-0 z-30 text-center text-sm font-extrabold text-white" style={{ textShadow: '0 0 4px #8E0F1B, 0 1px 3px #000' }}>
                  −1 ❤️
                </span>
              )}
              {fx.map(e => (
                <div key={e.id} className="absolute inset-0 z-30 pointer-events-none">
                  <PlayerEffect kind={e.kind} size={avatar} align={edge} />
                </div>
              ))}
            </div>
            <div
              className={`relative z-10 ${n >= 7 ? '-mt-1' : '-mt-2'} px-1.5 py-[3px] rounded-lg border shadow-sm flex flex-col items-center gap-[3px] ${
                p.out ? 'bg-[#F0E8D6] border-[#E4D9BF] opacity-70' : isMover ? 'bg-[#FFF6D6] border-[#D9A72E]' : 'bg-[#FFFDF7] border-[#E4D9BF]'
              }`}
              style={{ maxWidth: Math.max(n >= 7 ? 62 : 76, sizing.maxW * layout.scale) }}
            >
              <span className={`text-[11px] font-semibold leading-none truncate max-w-full ${p.out ? 'line-through text-[#7C7461]' : 'text-[#23201A]'}`}>
                {p.id === view.me ? 'Du' : name}
              </span>
              <span className="flex items-center gap-1">
                <Lives p={p} />
                {bots.has(p.id) && p.lives > 0 && (n >= 7
                  ? <span className="text-[10px] leading-none" role="img" aria-label="Bot">🤖</span>
                  : <span className="rounded bg-[#5B3F99] px-1 text-[8px] font-bold leading-[11px] text-white">Bot</span>)}
              </span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
