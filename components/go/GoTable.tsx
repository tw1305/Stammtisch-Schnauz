'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import PlayerAvatar from '@/components/ui/PlayerAvatar'
import { PlayerEffect, type GameEffect } from '@/components/ui/GameEffects'
import { FinalDuel, NoobSign, RainCloud, type NoobSignState } from '@/components/ui/RoundEffects'
import Snowfall from '@/components/ui/Snowfall'
import { ACTIVE_BG, SNOWING } from '@/lib/table-scene'
import { layoutGo } from '@/lib/go/table-layout'
import { AWAY_TURN_MS, START_LIVES, TURN_MS } from '@/lib/go/rules'
import { cardName } from '@/lib/go/cards'
import { toMove } from '@/lib/go/engine'
import { animationsEnabled, reducedMotion } from '@/lib/feedback'
import type { PlayerView, RoundView } from '@/lib/go/view'
import type { Player } from '@/types/database'
import { MOVE_COLOR, MOVE_SHORT, isMove, isThrown, type MoveEvent } from './moves'
import CardFan from './CardFan'
import PlayingCard, { CARD_RADIUS, CARD_RATIO } from './PlayingCard'
import Showdown from './Showdown'

export type Stamp = { id: number; text: string; color: string }

type Props = {
  view: RoundView
  players: Map<string, Player>
  bots: Set<string>
  selectedMid: number | null
  /** Middle cards may be tapped. */
  canPick: boolean
  onPickMid: (i: number) => void
  nameOf: (id: string) => string
  /** Big word across the table for a moment, e.g. when somebody knocks. */
  stamp: Stamp | null
  /** Players who have just lost a life (key changes per hand). */
  lifeLost: { key: string; ids: string[] } | null
  effects: GameEffect[]
  duel: boolean
  /** Emojis just sent, by player. */
  reactions?: Record<string, { id: number; emoji: string }>
  winStreaks?: Map<string, number>
  noobSigns?: Map<string, NoobSignState>
  rainClouds?: Set<string>
}

/** Ring around the portrait that empties until the deadline. */
function ClockRing({ deadline, total, size }: { deadline: number; total: number; size: number }) {
  const ref = useRef<SVGCircleElement>(null)
  useEffect(() => {
    const left = Math.max(0, deadline - Date.now())
    // Always the last `total` ms of the same animation, so the colours match the time left.
    const anim = ref.current?.animate(
      [
        { strokeDashoffset: '0', stroke: '#2BE36B' },
        { strokeDashoffset: '0.37', stroke: '#2BE36B', offset: 0.37 },
        { strokeDashoffset: '0.42', stroke: '#FFC21A', offset: 0.42 },
        { strokeDashoffset: '0.64', stroke: '#FFC21A', offset: 0.64 },
        { strokeDashoffset: '0.68', stroke: '#FF3B2F', offset: 0.68 },
        { strokeDashoffset: '1', stroke: '#FF3B2F' },
      ],
      { duration: total, fill: 'forwards' }
    )
    if (anim) anim.currentTime = Math.max(0, total - left)
    return () => anim?.cancel()
  }, [deadline, total])
  const box = size + 20
  return (
    <svg className="absolute pointer-events-none -rotate-90" style={{ left: -10, top: -10, width: box, height: box }} viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="44" fill="none" stroke="#fff" strokeWidth="12" />
      <circle cx="50" cy="50" r="44" fill="none" stroke="#1B140A" strokeWidth="9" />
      <circle ref={ref} cx="50" cy="50" r="44" fill="none" stroke="#2BE36B" strokeWidth="9" pathLength={1} strokeDasharray="1" />
    </svg>
  )
}

/** Hearts: red ones are left, empty ones are lost. `narrow`: for the small name plates. */
export function Lives({ p, size = 11, narrow = false }: { p: Pick<PlayerView, 'lives' | 'out'>; size?: number; narrow?: boolean }) {
  if (p.out) return <span className="text-[10px] font-bold text-[#A3192B] leading-none whitespace-nowrap">🪦 raus</span>
  if (p.lives === 0) {
    return <span className={`whitespace-nowrap font-bold leading-none text-[#1D6FA5] ${narrow ? 'text-[9px] tracking-tight' : 'text-[10px]'}`}>{narrow ? '' : '🌊 '}schwimmt</span>
  }
  return (
    <span className="flex gap-[2px]" role="img" aria-label={`${p.lives} Leben`}>
      {Array.from({ length: START_LIVES }, (_, i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" className="shrink-0" aria-hidden="true">
          <path
            d="M12 21.500C5 16 2 12.500 2 8.200 2 5 4.300 2.800 7.100 2.800c2.100 0 3.900 1.200 4.900 3.100 1-1.900 2.800-3.100 4.900-3.100C19.700 2.800 22 5 22 8.200c0 4.300-3 7.800-10 13.300z"
            fill={i < p.lives ? '#DB2136' : '#F1E7D2'}
            stroke={i < p.lives ? '#8E0F1B' : '#B9A77E'}
            strokeWidth="2"
          />
        </svg>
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
  view, players, bots, selectedMid, canPick, onPickMid, nameOf, stamp, lifeLost, effects, duel, reactions, winStreaks, noobSigns, rainClouds,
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

  // The whole table jumps a little when somebody knocks.
  const stampId = stamp?.id
  useEffect(() => {
    if (!stampId || !animationsEnabled() || reducedMotion()) return
    boxRef.current?.animate(
      [{ transform: 'none' }, { transform: 'translate(-5px, 3px)' }, { transform: 'translate(5px, -3px)' }, { transform: 'translate(-3px, 2px)' }, { transform: 'none' }],
      { duration: 320, delay: 120 }
    )
  }, [stampId])

  const n = view.players.length
  const mine = Math.max(0, view.players.findIndex(p => p.id === view.me))
  const layout = box.w > 0 ? layoutGo(box.w, box.h, n, CARD_RATIO) : null
  const sizeOf = (id: string) => ((id === view.me ? layout?.myAvatar : layout?.avatar) ?? 0)
  const mover = toMove(view)
  // Everybody sees themselves at the front, the others follow clockwise around the table.
  const px = (i: number) => layout!.seats[(i - mine + n) % n]
  const active = view.players.map((p, i) => ({ p, i })).filter(x => !x.p.out)
  const cardW = layout?.middle.cardW ?? 0

  // Every player's last move of this hand. Which cards it moved is for everybody to remember.
  const moves = new Map<string, MoveEvent>()
  for (const e of view.log) if (isMove(e)) moves.set(e.player, e)
  const latest = view.log.findLast(e => e.type !== 'handEnd' && e.type !== 'roundEnd')
  const thrown = isThrown(view.result)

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
        {SNOWING && <Snowfall />}
      </div>

      {layout && duel && active.length === 2 && (
        <FinalDuel a={px(active[0].i)} b={px(active[1].i)} avatar={layout.avatar} width={box.w} height={box.h} />
      )}

      {/* Open cards */}
      {layout && (
        <div
          className="absolute -translate-x-1/2 -translate-y-1/2 flex z-[25] transition-opacity duration-500"
          style={{ left: layout.middle.x, top: layout.middle.y, gap: cardW * 0.08, opacity: thrown ? 0.45 : 1 }}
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
                className="relative transition-transform duration-150"
                style={{
                  width: cardW, height: cardW * CARD_RATIO, borderRadius: CARD_RADIUS,
                  transform: picked ? 'translateY(-10%) scale(1.08)' : undefined,
                  boxShadow: picked
                    ? '0 0 0 4px #FFD24A, 0 8px 16px rgba(0,0,0,0.5)'
                    : card ? undefined : 'inset 0 0 0 1.5px rgba(255,244,214,0.35)',
                }}
              >
                {card && <span key={card} data-card className="relative block w-full h-full" style={{ borderRadius: CARD_RADIUS, boxShadow: '0 3px 7px rgba(0,0,0,0.45)' }}><PlayingCard card={card} /></span>}
              </button>
            )
          })}
        </div>
      )}

      {/* Feuer or Schnauz thrown into the middle */}
      {layout && thrown && (
        <div className="absolute z-[41] -translate-x-1/2 -translate-y-1/2 pointer-events-none" style={{ left: layout.middle.x, top: layout.middle.y - cardW * 0.05 }}>
          <Showdown key={`${view.id}:${view.handNo}`} view={view} nameOf={nameOf} cardWidth={cardW} />
        </div>
      )}

      {layout && stamp && (
        <div className="absolute z-[41] -translate-x-1/2 -translate-y-1/2 pointer-events-none" style={{ left: layout.middle.x, top: layout.middle.y }}>
          <span
            key={stamp.id}
            className="go-stamp-out block whitespace-nowrap rounded-2xl border-4 border-white px-5 py-3 font-[family-name:var(--font-display)] text-4xl font-black leading-none text-white shadow-2xl"
            style={{ background: stamp.color }}
          >
            {stamp.text}
          </span>
        </div>
      )}

      {/* Players */}
      {layout && view.players.map((p, i) => {
        const player = players.get(p.id)
        const name = player?.name ?? '?'
        const pos = px(i)
        const isMover = mover === p.id
        const fx = effects.filter(e => e.playerId === p.id)
        const move = moves.get(p.id)
        const acted = !!move && latest === move
        const edge = pos.x > box.w * 0.7 ? 'right' : pos.x < box.w * 0.3 ? 'left' : 'center'
        const avatar = sizeOf(p.id)
        const lost = lifeLost?.ids.includes(p.id)
        // Whoever has just thrown Feuer or Schnauz into the middle has none left.
        const holds = p.id !== view.me && !p.out && p.cards > 0 && !(thrown && view.result!.by.includes(p.id))
        return (
          <div
            key={p.id}
            className="absolute flex flex-col items-center"
            style={{ left: pos.x, top: pos.y - avatar / 2, translate: '-50% 0', zIndex: fx.length || reactions?.[p.id] ? 40 : acted || isMover ? 20 : 12 }}
          >
            <div className="relative shrink-0 rounded-full" data-go={`seat-${p.id}`} style={acted ? { boxShadow: `0 0 0 4px ${MOVE_COLOR[move.type]}, 0 0 0 6px #fff, 0 0 22px 8px ${MOVE_COLOR[move.type]}` } : undefined}>
              {holds && <CardFan size={avatar} angle={edge === 'left' ? 38 : edge === 'right' ? -38 : 58} />}
              {isMover && view.deadline && <ClockRing key={view.deadline} deadline={view.deadline} total={p.away ? AWAY_TURN_MS : TURN_MS} size={avatar} />}
              {/* Out: still easy to recognise, but without colour and with a clear stamp. */}
              <div style={{ filter: p.out ? 'grayscale(1) brightness(0.95)' : undefined, transition: 'filter 0.7s' }}>
                <PlayerAvatar name={name} avatarUrl={player?.avatar_url} size={avatar} birthday={p.out ? null : player?.birthday} winStreak={p.out ? 0 : (winStreaks?.get(p.id) ?? 0)} />
              </div>
              {p.out && (
                <span className="absolute left-1/2 z-10 -translate-x-1/2 -rotate-6 rounded-md border-[1.5px] border-white bg-[#C2182B] font-black uppercase leading-none tracking-wide text-white shadow-lg" style={{ bottom: p.id === view.me ? 0 : layout.overlap - 1, fontSize: Math.max(10, avatar * 0.19), padding: '0.2em 0.4em' }}>
                  Raus
                </span>
              )}
              {noobSigns?.has(p.id) && <NoobSign size={avatar} state={noobSigns.get(p.id)!} />}
              {rainClouds?.has(p.id) && <RainCloud size={avatar} raised={noobSigns?.has(p.id)} />}
              {view.dealer === p.id && <Tag title="Geber" style={{ left: -5, top: -4, background: '#2E6B3A' }}>G</Tag>}
              {p.away && !p.out && <Tag title="Abwesend" style={{ left: -5, bottom: 4, background: '#5B6B86' }}>💤</Tag>}
              {move && p.id !== view.me && !p.out && !isMover && !view.result && (
                <span
                  key={move.seq}
                  className={`${acted ? 'go-move' : ''} absolute z-30 whitespace-nowrap rounded-full border-2 border-white px-2 py-[3px] font-extrabold leading-none text-white shadow-md ${n >= 7 ? 'text-[10px]' : 'text-xs'}`}
                  style={{
                    background: MOVE_COLOR[move.type], bottom: '84%',
                    ...(edge === 'right' ? { right: 0, transformOrigin: 'right' } : edge === 'left' ? { left: 0, transformOrigin: 'left' } : { left: '50%', translate: '-50% 0' }),
                  }}
                >
                  {MOVE_SHORT[move.type]}
                </span>
              )}
              {reactions?.[p.id] && (
                <span key={reactions[p.id].id} className="go-emoji pointer-events-none absolute left-1/2 top-1/2 z-40 leading-none" style={{ fontSize: Math.max(44, avatar * 0.8) }} role="img" aria-label={`${name}: ${reactions[p.id].emoji}`}>
                  {reactions[p.id].emoji}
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
            {p.id !== view.me && <div
              className={`relative z-10 ${layout.plateW < 80 ? 'px-1' : 'px-1.5'} py-[3px] rounded-lg border shadow-sm flex flex-col items-center gap-[3px] ${
                p.out ? 'bg-[#D9D3C5] border-[#A79F8C]' : isMover ? 'bg-[#FFF6D6] border-[#D9A72E]' : 'bg-[#FFFDF7] border-[#E4D9BF]'
              }`}
              style={{ maxWidth: layout.plateW, marginTop: -layout.overlap }}
            >
              <span className={`text-[11px] font-semibold leading-none truncate max-w-full ${p.out ? 'text-[#4F493C]' : 'text-[#23201A]'}`}>
                {name}
              </span>
              <span className="flex items-center gap-1">
                <Lives p={p} size={n >= 7 ? 10 : 12} narrow={layout.plateW < 80} />
                {bots.has(p.id) && p.lives > 0 && (layout.plateW < 80
                  ? <span className="text-[10px] leading-none" role="img" aria-label="Bot">🤖</span>
                  : <span className="rounded bg-[#5B3F99] px-1 text-[8px] font-bold leading-[11px] text-white">Bot</span>)}
              </span>
            </div>}
          </div>
        )
      })}
    </div>
  )
}
