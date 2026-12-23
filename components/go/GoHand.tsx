'use client'

import { cardName, scoreHand, scoreLabel, type Card } from '@/lib/go/cards'
import { toMove, whyNot, type ActionType, type GoAction } from '@/lib/go/engine'
import { ERROR_TEXT } from '@/lib/go/text'
import type { RoundView } from '@/lib/go/view'
import { Lives } from './GoTable'
import { headline } from './headline'
import { MOVE_COLOR, isThrown, type Move } from './moves'
import PlayingCard, { CARD_RADIUS, CARD_RATIO } from './PlayingCard'
import StatusBar, { STATUS_H } from './StatusBar'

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
export const HAND_HEIGHT = `calc(${CARD_H} + 2 * ${BUTTON_H} + ${STATUS_H + 52}px)`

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
  const bar = { action: headline(view, nameOf), paused, pausedLeft, pauseButton }
  if (!me) {
    return (
      <div className="px-3 pt-1.5 text-center">
        <StatusBar {...bar} prompt={null} value={null} deadline={null} />
        <p className="mt-6 font-[family-name:var(--font-display)] text-xl font-bold text-[#23201A]">Du schaust zu 👀</p>
        <p className="mt-1 text-sm text-[#7C7461]">Dazusetzen kannst du dich nach der Runde.</p>
      </div>
    )
  }
  const myMove = mover === me.id

  if (me.out) {
    return (
      <div className="px-3 pt-1.5 pb-4 text-center">
        <StatusBar {...bar} prompt={null} value={null} deadline={null} />
        <p className="mt-6 font-[family-name:var(--font-display)] text-xl font-bold text-[#23201A]">Du bist raus 🪦</p>
        <p className="text-sm text-[#7C7461] mt-1">Schau den anderen zu, bis die Runde fertig ist.</p>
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
      <div className="px-3 pt-1.5 pb-3">
        <StatusBar {...bar} action={null} prompt={seen ? 'Behalten oder hinlegen?' : 'Du gibst!'} value={seen && scoreLabel(scoreHand(seen))} lives={<Lives p={me} size={12} />} deadline={view.deadline} />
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
  const prompt = !myMove || view.phase !== 'turn' ? null : view.knockedBy ? 'Letzter Zug!' : 'Du bist dran!'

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
    <div className="px-3 pt-1.5 pb-3">
      <StatusBar
        {...bar}
        prompt={prompt}
        value={view.score && !thrown ? scoreLabel(view.score) : null}
        lives={<Lives p={me} size={12} />}
        deadline={myMove ? view.deadline : null}
      />

      <div className="mt-3 flex justify-center">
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
                  transform: on ? 'translateY(-5px)' : undefined,
                  boxShadow: on ? '0 0 0 4px #F0B400, 0 8px 14px rgba(0,0,0,0.35)' : undefined,
                }}
              >
                <span key={c} data-card className="relative block w-full h-full" style={{ borderRadius: CARD_RADIUS, boxShadow: '0 2px 6px rgba(0,0,0,0.35)' }}><PlayingCard card={c} /></span>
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
