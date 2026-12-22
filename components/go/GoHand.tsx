'use client'

import { useEffect, useRef } from 'react'
import { cardName, scoreHand, scoreLabel, type Card } from '@/lib/go/cards'
import { toMove, whyNot, type ActionType, type GoAction } from '@/lib/go/engine'
import { TURN_MS } from '@/lib/go/rules'
import { MY_AVATAR } from '@/lib/go/table-layout'
import { ERROR_TEXT } from '@/lib/go/text'
import type { RoundView } from '@/lib/go/view'
import { Lives } from './GoTable'
import { MOVE_COLOR, isThrown, type Move } from './moves'
import PlayingCard, { CARD_RADIUS, CARD_RATIO } from './PlayingCard'
import { clockColor, useSeconds } from './useSeconds'

export type Pick = { hand: number | null; mid: number | null; move: 'swapAll' | 'shove' | 'knock' | 'stay' | null; hint: string | null }
export const NO_PICK: Pick = { hand: null, mid: null, move: null, hint: null }

type Props = {
  view: RoundView
  nameOf: (id: string) => string
  pick: Pick
  setPick: (p: Pick) => void
  onAct: (a: GoAction) => void
  /** The clock stands still with so many ms left; nothing can be played then. */
  pausedLeft: number | null
  /** Small button beside the clock (test mode). */
  pauseButton: React.ReactNode
  /** I'm out: play the rest quickly (against bots only). */
  onSkip?: () => void
}

const CARD_W = 'min(27vw, 122px, 16dvh - 28px)'
const CARD_H = `calc(${CARD_W} * ${CARD_RATIO})`
const CARD_BOX: React.CSSProperties = { width: CARD_W, height: CARD_H, borderRadius: CARD_RADIUS }
const BUTTON_H = 'clamp(42px, 6.6dvh, 58px)'
/** Same height in every phase, so the table above never jumps. */
export const HAND_HEIGHT = `calc(${CARD_H} + 2 * ${BUTTON_H} + 114px)`

/** My time left as a big number, right beside my portrait; stands still during a break. */
function MyClock({ deadline, pausedLeft }: { deadline: number | null; pausedLeft: number | null }) {
  const running = useSeconds(deadline)
  const left = pausedLeft === null ? running : Math.ceil(pausedLeft / 1000)
  if (left === null) return null
  return (
    <span
      className={`flex h-9 min-w-[52px] items-center justify-center rounded-full px-2 text-xl font-black leading-none tabular-nums text-white shadow ${pausedLeft === null && left <= 10 ? 'go-hurry' : ''}`}
      style={{ background: clockColor(left) }}
      role="timer"
      aria-label={`Noch ${left} Sekunden`}
    >
      {left}<span className="ml-0.5 text-xs font-bold">s</span>
    </span>
  )
}

function ClockBar({ deadline }: { deadline: number | null }) {
  const ref = useRef<HTMLDivElement>(null)
  const left = useSeconds(deadline)
  useEffect(() => {
    if (!deadline) return
    const anim = ref.current?.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: TURN_MS, fill: 'forwards' })
    if (anim) anim.currentTime = Math.max(0, TURN_MS - (deadline - Date.now()))
    return () => anim?.cancel()
  }, [deadline])
  return (
    <div className={`mt-1.5 h-2 overflow-hidden rounded-full ${deadline ? 'bg-[#DCCFAE]' : ''}`} aria-hidden="true">
      {deadline && <div ref={ref} className="h-full origin-left rounded-full transition-colors duration-500" style={{ background: clockColor(left ?? 30) }} />}
    </div>
  )
}

/** Line above the cards: whose turn, what my cards are worth, my lives, my time. */
function StatusRow({ text, mine, value, lives, deadline, pausedLeft, pauseButton }: {
  text: string
  /** It's my move: the clock is mine. */
  mine: boolean
  value: string | null
  lives?: React.ReactNode
  deadline: number | null
  pausedLeft: number | null
  pauseButton: React.ReactNode
}) {
  return (
    <>
      {/* My portrait belongs to the table (GoTable) and hangs into the gap in the middle. */}
      <div className="flex items-center" style={{ height: MY_AVATAR + 8, gap: MY_AVATAR + 32 }}>
        <div className="flex min-w-0 flex-1 flex-col items-center gap-1">
          <p className={`text-center font-extrabold leading-tight ${mine ? 'text-lg text-[#1E7A35]' : 'line-clamp-2 text-[15px] text-[#5F5746]'}`} role="status">{text}</p>
          {lives}
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5">
          {mine && <MyClock deadline={deadline} pausedLeft={pausedLeft} />}
          {pauseButton}
          {value && (
            <p className="whitespace-nowrap text-center text-[11px] leading-none text-[#5F5746]">
              Wert<span className={`mt-0.5 block font-extrabold leading-none text-[#23201A] ${/^\d/.test(value) ? 'text-xl' : 'text-sm'}`}>{value}</span>
            </p>
          )}
        </div>
      </div>
      <ClockBar deadline={deadline} />
    </>
  )
}

/** The move the current selection stands for, and the hand it leads to. */
function chosen(view: RoundView, pick: Pick): { action: GoAction & { type: Move }; label: string; hand: Card[] } | null {
  if (pick.move === 'swapAll') return { action: { type: 'swapAll' }, label: 'Alle drei tauschen', hand: view.middle }
  if (pick.move === 'shove') return { action: { type: 'shove' }, label: 'Schieben', hand: view.hand }
  if (pick.move === 'knock') return { action: { type: 'knock' }, label: '✊ Klopfen', hand: view.hand }
  if (pick.move === 'stay') return { action: { type: 'stay' }, label: 'Karten behalten', hand: view.hand }
  if (pick.hand === null || pick.mid === null) return null
  const { hand, mid } = pick
  return {
    action: { type: 'swapOne', handIndex: hand, middleIndex: mid },
    label: `${cardName(view.hand[hand])} gegen ${cardName(view.middle[mid])}`,
    hand: view.hand.map((c, i) => (i === hand ? view.middle[mid] : c)),
  }
}

export default function GoHand({ view, nameOf, pick, setPick, onAct, pausedLeft, pauseButton, onSkip }: Props) {
  const paused = pausedLeft !== null
  const me = view.players.find(p => p.id === view.me)
  const mover = toMove(view)
  if (!me) {
    return (
      <div className="px-4 pt-8 text-center">
        <p className="font-[family-name:var(--font-display)] text-xl font-bold text-[#23201A]">Du schaust zu 👀</p>
        <p className="mt-1 text-sm text-[#7C7461]">{mover ? `${nameOf(mover)} ist dran.` : 'Gleich geht es weiter.'} Dazusetzen kannst du dich nach der Runde.</p>
      </div>
    )
  }
  const myMove = mover === me.id

  if (me.out) {
    return (
      <div className="px-4 pb-4 text-center" style={{ paddingTop: MY_AVATAR + 4 }}>
        <p className="font-[family-name:var(--font-display)] text-xl font-bold text-[#23201A]">Du bist raus 🪦</p>
        <p className="text-sm text-[#7C7461] mt-1">
          {mover ? `${nameOf(mover)} ist dran.` : 'Schau den anderen zu, bis die Runde fertig ist.'}
        </p>
        {pauseButton && <div className="mt-2 flex justify-center">{pauseButton}</div>}
        {onSkip && (
          <button onClick={onSkip} className="mt-3 rounded-xl border border-[#E4D9BF] bg-[#FFFDF7] px-4 py-2.5 text-sm font-semibold text-[#23201A]">
            ⏩ Schnell zu Ende spielen
          </button>
        )}
      </div>
    )
  }

  // ---- Dealer's choice ----
  if (view.phase === 'dealer' && myMove) {
    const seen = view.packets!.seen
    return (
      <div className="px-3 pt-0.5 pb-3">
        <StatusRow text={paused ? 'Pause' : seen ? 'Behalten?' : 'Du gibst!'} mine value={seen && scoreLabel(scoreHand(seen))} deadline={view.deadline} pausedLeft={pausedLeft} pauseButton={pauseButton} />
        {seen ? (
          <>
            <div className="mt-2 flex justify-center gap-2">
              {seen.map((c, i) => (
                <div key={c} className="go-flip-in relative drop-shadow-md" style={{ ...CARD_BOX, animationDelay: `${i * 70}ms` }}>
                  <PlayingCard card={c} />
                </div>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button disabled={paused} onClick={() => onAct({ type: 'keep' })} className="disabled:opacity-45 rounded-2xl bg-[#2E6B3A] px-2 text-base font-bold text-white shadow-md" style={{ height: BUTTON_H }}>Behalten</button>
              <button disabled={paused} onClick={() => onAct({ type: 'lay' })} className="disabled:opacity-45 rounded-2xl bg-[#A35A00] px-2 text-base font-bold text-white shadow-md" style={{ height: BUTTON_H }}>In die Mitte legen</button>
            </div>
            <p className="mt-2 text-center text-[13px] text-[#5F5746]">Legst du sie hin, spielst du mit dem anderen Kartenstapel.</p>
          </>
        ) : (
          <>
            <div className="mt-2 flex justify-center gap-6">
              {([0, 1] as const).map(k => (
                <button key={k} disabled={paused} onClick={() => onAct({ type: 'look', packet: k })} aria-label={`Kartenstapel ${k + 1} ansehen`} className="relative active:scale-95 transition-transform" style={{ width: `calc(${CARD_W} + 20px)`, height: `calc(${CARD_H} + 10px)` }}>
                  {[0, 1, 2].map(i => (
                    <span key={i} className="absolute" style={{ ...CARD_BOX, left: i * 10, top: i * 5, boxShadow: '0 2px 6px rgba(0,0,0,0.45)' }}><PlayingCard card={null} /></span>
                  ))}
                </button>
              ))}
            </div>
            <p className="mt-4 text-center text-sm font-semibold text-[#23201A]">Tippe auf einen Kartenstapel, um ihn anzusehen.</p>
          </>
        )}
      </div>
    )
  }

  // ---- Normal play ----
  const canPlay = myMove && view.phase === 'turn' && !paused
  const choice = canPlay ? chosen(view, pick) : null
  // Feuer or Schnauz: my cards have just been thrown into the middle.
  const thrown = isThrown(view.result) && view.result!.by.includes(me.id)
  const status =
    paused ? 'Pause'
    : view.phase === 'dealer' ? `${nameOf(view.dealer)} gibt.`
      : !mover ? (isThrown(view.result) ? '' : 'Aufgedeckt!')
        : !myMove ? `${nameOf(mover)} ist dran.`
          : view.knockedBy ? 'Letzter Zug!' : 'Du bist dran!'

  const chip = (move: NonNullable<Pick['move']>, label: string) => {
    const error = canPlay ? whyNot(view, me, move as ActionType) : null
    const on = pick.move === move
    const off = !canPlay || !!error
    return (
      <button
        key={move}
        disabled={!canPlay}
        aria-disabled={!!error}
        aria-pressed={on}
        onClick={() => setPick(error ? { ...NO_PICK, hint: ERROR_TEXT[error] } : { ...NO_PICK, move: on ? null : move })}
        className={`flex-1 rounded-2xl px-1 text-[15px] font-bold leading-tight transition-[transform,opacity] ${off ? 'border-2' : 'text-white shadow-md active:scale-95'}`}
        style={{
          height: BUTTON_H,
          ...(off
            ? { borderColor: `${MOVE_COLOR[move]}66`, background: `${MOVE_COLOR[move]}14`, color: `${MOVE_COLOR[move]}B3` }
            : { background: MOVE_COLOR[move] }),
          boxShadow: on ? `0 0 0 3px #FBF6EA, 0 0 0 6px ${MOVE_COLOR[move]}` : undefined,
        }}
      >
        {label}
      </button>
    )
  }

  return (
    <div className="px-3 pt-0.5 pb-3">
      <StatusRow
        text={status}
        mine={myMove && view.phase === 'turn'}
        value={view.score && !thrown ? scoreLabel(view.score) : null}
        lives={<Lives p={me} size={12} />}
        deadline={myMove ? view.deadline : null}
        pausedLeft={pausedLeft}
        pauseButton={pauseButton}
      />

      <div className="mt-2 flex justify-center">
        <div className="flex gap-2" data-go="hand" style={{ minHeight: CARD_H, minWidth: `calc(${CARD_W} * 3 + 16px)` }}>
          {view.hand.map((c, i) => {
            const on = pick.hand === i
            return (
              <button
                key={i}
                data-go={`own-${i}`}
                disabled={!canPlay}
                aria-pressed={on}
                aria-label={`Deine Karte: ${cardName(c)}`}
                onClick={() => setPick({ ...NO_PICK, hand: on ? null : i, mid: pick.mid })}
                className="relative transition-[transform,box-shadow] duration-150"
                style={{
                  ...CARD_BOX,
                  visibility: thrown ? 'hidden' : undefined,
                  transform: on ? 'translateY(-8px)' : undefined,
                  boxShadow: on ? '0 0 0 4px #F0B400, 0 8px 14px rgba(0,0,0,0.35)' : '0 2px 6px rgba(0,0,0,0.35)',
                }}
              >
                <span key={c} className="relative block w-full h-full go-card-in"><PlayingCard card={c} /></span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="mt-3 flex gap-2">
        {chip('swapAll', 'Alle tauschen')}
        {view.knockedBy ? chip('stay', 'Behalten') : [chip('shove', 'Schieben'), chip('knock', 'Klopfen')]}
      </div>

      <button
        disabled={!choice}
        onClick={() => choice && onAct(choice.action)}
        className={`mt-2 w-full rounded-2xl px-2 text-base leading-tight font-bold transition-colors ${choice ? 'text-white shadow-md' : 'bg-[#EFE5CC] text-[#5F5746]'}`}
        style={{ height: BUTTON_H, background: choice ? MOVE_COLOR[choice.action.type] : undefined }}
      >
        {choice ? (
          <>
            {choice.label}{choice.action.type === 'shove' || choice.action.type === 'knock' || choice.action.type === 'stay' ? ': bestätigen' : ''}
            {(choice.action.type === 'swapOne' || choice.action.type === 'swapAll') && (
              <span className="block text-xs font-medium text-white/85">danach {scoreLabel(scoreHand(choice.hand))}</span>
            )}
          </>
        ) : (
          <span className="block text-[13px] font-medium">
            {pick.hint ?? (canPlay ? 'Eine Handkarte und eine Karte der Mitte antippen' : paused ? 'Das Spiel ist angehalten' : 'Gleich geht es weiter')}
          </span>
        )}
      </button>
    </div>
  )
}
