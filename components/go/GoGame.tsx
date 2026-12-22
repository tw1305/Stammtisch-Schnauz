'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { EFFECT_DURATION, type EffectKind, type GameEffect } from '@/components/ui/GameEffects'
import type { NoobSignState } from '@/components/ui/RoundEffects'
import { possibleWin } from '@/lib/effects'
import {
  animationsEnabled, feedbackCards, feedbackEliminate, feedbackFire, feedbackKnock, feedbackLifeLost, feedbackYourTurn,
} from '@/lib/feedback'
import { toMove, type GoAction } from '@/lib/go/engine'
import type { RoundView } from '@/lib/go/view'
import type { Player } from '@/types/database'
import CardFlights from './CardFlights'
import { IconButton } from './Chat'
import GoHand, { HAND_HEIGHT, NO_PICK, type Pick } from './GoHand'
import GoResultSheet from './GoResultSheet'
import GoTable, { type Stamp } from './GoTable'
import { MOVE_COLOR, isThrown } from './moves'
import { preloadCards } from './PlayingCard'
import { THROW_MS } from './Showdown'
import { useCardFlights } from './useCardFlights'

type Props = {
  /** Only what I may see. The same component works for a local and for a server game. */
  view: RoundView
  players: Map<string, Player>
  bots: Set<string>
  roundNo: number
  onAct: (a: GoAction) => void
  onNext: () => void
  onLeave: () => void
  onSkip?: () => void
  /** Online: I've done my part for the next hand, these players haven't yet ("" if it isn't up to them). */
  waitingFor?: string | null
  /** Test mode: stops the clock and lets it go on. Missing where that isn't possible. */
  onPause?: (on: boolean) => void
  /** The clock stands still: ms left, and who stopped it (online). */
  paused?: { left: number; by?: string } | null
  /** Moves are being rushed through: no sounds, announcements across the table or flying cards. */
  rushed?: boolean
  tools?: React.ReactNode
  /** Hides the hand result once the round result is on screen. */
  resultOpen: boolean
  reactions?: Record<string, { id: number; emoji: string }>
  winStreaks?: Map<string, number>
  noobSigns?: Map<string, NoobSignState>
  rainClouds?: Set<string>
}

export default function GoGame({
  view, players, bots, roundNo, onAct, onNext, onLeave, onSkip, waitingFor = null, onPause, paused = null, rushed = false, tools, resultOpen, reactions, winStreaks, noobSigns, rainClouds,
}: Props) {
  const root = useRef<HTMLDivElement>(null)
  const { flights, fly } = useCardFlights(root, view.me)
  const [stamp, setStamp] = useState<Stamp | null>(null)
  const [lifeLost, setLifeLost] = useState<{ key: string; ids: string[] } | null>(null)
  const [effects, setEffects] = useState<GameEffect[]>([])
  const [duel, setDuel] = useState(false)
  const [revealed, setRevealed] = useState<string | null>(null)
  const effectId = useRef(0)
  const nameOf = (id: string) => (id === view.me ? 'Du' : (players.get(id)?.name ?? '?'))

  // A selection only counts for the turn it was made in.
  const turnKey = `${view.id}:${view.handNo}:${view.log.at(-1)?.seq}`
  const [picked, setPicked] = useState<{ key: string; pick: Pick }>({ key: '', pick: NO_PICK })
  const pick = picked.key === turnKey ? picked.pick : NO_PICK
  const setPick = (p: Pick) => setPicked({ key: turnKey, pick: p })

  function playEffect(kind: EffectKind, playerId: string) {
    if (!animationsEnabled()) return
    const id = ++effectId.current
    setEffects(list => [...list, { id, kind, playerId }])
    setTimeout(() => setEffects(list => list.filter(e => e.id !== id)), EFFECT_DURATION[kind])
  }

  function showStamp(id: number, text: string, color: string) {
    if (!animationsEnabled()) return
    setStamp({ id, text, color })
    setTimeout(() => setStamp(s => (s?.id === id ? null : s)), 2300)
  }

  useEffect(preloadCards, [])

  // Sounds and animations for everything that happened since the last render.
  const seen = useRef<{ round: string; seq: number } | null>(null)
  useLayoutEffect(() => {
    const last = view.log.at(-1)?.seq ?? 0
    const prev = seen.current
    seen.current = { round: view.id, seq: last }
    // Reload in the middle of a hand: just show the table. A fresh deal is played.
    const from = prev?.round === view.id ? prev.seq : view.log.length === 1 ? 0 : last
    const missed = view.log.filter(e => e.seq > from)
    if (missed.length === 0 || rushed) return
    // After a gap (phone locked, no connection) only the latest move is played, not all of them at once.
    const moves = missed.flatMap((e, i) => ('player' in e && e.type !== 'look' ? [i] : []))
    const news = moves.length > 1 || (moves.length === 1 && missed.some(e => e.type === 'deal')) ? missed.slice(moves.at(-1)) : missed
    for (const e of news) {
      fly(e, view.players.filter(p => !p.out).map(p => p.id), view.hand, isThrown(view.result) ? view.result!.by : [])
      if (e.type === 'deal') {
        feedbackCards(view.players.filter(p => !p.out).length)
        const left = view.players.filter(p => !p.out).length
        if (left === 2 && view.players.length > 2 && animationsEnabled() && !finalShown.current.has(view.id)) {
          finalShown.current.add(view.id)
          setDuel(true)
          setTimeout(() => setDuel(false), 2600)
        }
      } else if (e.type === 'knock') {
        feedbackKnock()
        showStamp(++effectId.current, `✊ ${e.player === view.me ? 'Du klopfst!' : `${nameOf(e.player)} klopft!`}`, MOVE_COLOR.knock)
      } else if (e.type === 'newMiddle') {
        feedbackCards(3)
        showStamp(++effectId.current, 'Neue Mitte!', MOVE_COLOR.shove)
      }
      else if (e.type === 'handEnd') {
        const r = e.result
        const consequences = () => {
          if (r.reason === 'feuer') {
            feedbackFire()
            playEffect('fire', r.by[0])
          }
          if (r.losers.length > 0) setLifeLost({ key: `${view.id}:${view.handNo}`, ids: r.losers.filter(id => !r.out.includes(id)) })
          if (r.out.length > 0) {
            if (r.reason !== 'feuer') feedbackEliminate()
            r.out.forEach(id => playEffect('rip', id))
          } else if (r.reason !== 'feuer' && view.me && r.losers.includes(view.me)) feedbackLifeLost()
        }
        // First everybody sees the three cards land in the middle, then what follows from it.
        if (isThrown(r) && animationsEnabled()) {
          feedbackCards(3)
          setTimeout(consequences, THROW_MS)
        } else consequences()
      } else if (e.type !== 'look' && e.type !== 'roundEnd') feedbackCards(e.type === 'swapOne' || e.type === 'shove' || e.type === 'stay' ? 1 : 3)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.id, view.log])
  const finalShown = useRef(new Set<string>())

  // A short ping when it becomes my turn.
  const myTurn = !!view.me && toMove(view) === view.me
  useEffect(() => {
    if (myTurn && !rushed) feedbackYourTurn()
  }, [myTurn, rushed, view.handNo])

  // Let the last move land before the cards are shown.
  const resultKey = view.result ? `${view.id}:${view.handNo}` : null
  const bigMoment = (view.result?.out.length ?? 0) > 0
  const revealMs = isThrown(view.result) ? THROW_MS + 2100 : bigMoment ? 2800 : 2200
  useEffect(() => {
    if (!resultKey) return
    const t = setTimeout(() => setRevealed(resultKey), animationsEnabled() ? revealMs : 700)
    return () => clearTimeout(t)
  }, [resultKey, revealMs])

  return (
    <div ref={root} className="relative flex flex-col h-full max-w-xl mx-auto w-full overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 pt-1 pb-1 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <button onClick={onLeave} aria-label="Tisch verlassen" className="w-9 h-9 shrink-0 rounded-full text-2xl leading-none text-[#23201A]">‹</button>
          <span className="font-[family-name:var(--font-display)] font-bold text-lg text-[#23201A] truncate">Runde {roundNo}</span>
          <span className="text-xs text-[#7C7461] whitespace-nowrap max-[379px]:hidden">Blatt {view.handNo}</span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="rounded-full bg-[#2E6B3A]/10 px-2.5 py-1 text-xs font-bold text-[#2E6B3A] whitespace-nowrap">
            💰 {possibleWin(view.stake, view.players.length)} €
          </span>
          {onPause && view.phase !== 'finished' && <IconButton label={paused ? 'Weiterspielen' : 'Spiel anhalten'} icon={paused ? '▶️' : '⏸️'} onClick={() => onPause(!paused)} />}
          {tools}
        </div>
      </div>

      <div className="flex-1 min-h-0 px-2">
        <GoTable
          view={view}
          players={players}
          bots={bots}
          selectedMid={pick.mid}
          canPick={myTurn && view.phase === 'turn'}
          onPickMid={i => setPick({ ...NO_PICK, hand: pick.hand, mid: pick.mid === i ? null : i })}
          nameOf={nameOf}
          stamp={stamp}
          lifeLost={lifeLost}
          effects={effects}
          duel={duel}
          reactions={reactions}
          winStreaks={winStreaks}
          noobSigns={noobSigns}
          rainClouds={rainClouds}
        />
      </div>

      <div className="shrink-0" style={{ minHeight: HAND_HEIGHT }}>
        <GoHand view={view} nameOf={nameOf} pick={pick} setPick={setPick} onAct={onAct} onSkip={onSkip} />
      </div>

      {view.result && revealed === resultKey && !resultOpen && <GoResultSheet view={view} nameOf={nameOf} onNext={onNext} waitingFor={waitingFor} />}
      <CardFlights flights={flights} />

      {/* Table and cards stay visible, but nothing can be played. The header stays usable. */}
      {paused && view.phase !== 'finished' && (
        <div className="absolute inset-x-0 bottom-0 top-12 z-[56] flex items-end bg-black/25 p-3">
          <div role="status" className="w-full rounded-3xl border-2 border-white bg-[#23201A] px-4 pt-3 pb-4 text-center text-white shadow-2xl">
            <p className="font-[family-name:var(--font-display)] text-2xl font-bold">⏸️ Pause</p>
            <p className="mt-0.5 text-sm text-white/85">
              {paused.by ? `${paused.by === view.me ? 'Du hast' : `${nameOf(paused.by)} hat`} angehalten. ` : ''}Die Uhr steht, noch {Math.ceil(paused.left / 1000)} Sekunden.
            </p>
            {onPause && <button onClick={() => onPause(false)} className="mt-3 min-h-12 w-full rounded-2xl bg-[#2E6B3A] text-base font-bold">▶ Weiterspielen</button>}
          </div>
        </div>
      )}
    </div>
  )
}
