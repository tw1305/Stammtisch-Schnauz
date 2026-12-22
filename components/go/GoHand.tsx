'use client'

import { useEffect, useState } from 'react'
import { cardName, scoreHand, scoreLabel, type Card } from '@/lib/go/cards'
import { toMove, whyNot, type ActionType, type GoAction } from '@/lib/go/engine'
import { ERROR_TEXT } from '@/lib/go/text'
import type { RoundView } from '@/lib/go/view'
import PlayingCard from './PlayingCard'
import { Lives } from './GoTable'

export type Pick = { hand: number | null; mid: number | null; move: 'swapAll' | 'shove' | 'knock' | 'stay' | null; hint: string | null }
export const NO_PICK: Pick = { hand: null, mid: null, move: null, hint: null }

type Props = {
  view: RoundView
  nameOf: (id: string) => string
  pick: Pick
  setPick: (p: Pick) => void
  onAct: (a: GoAction) => void
  /** I'm out: play the rest quickly (against bots only). */
  onSkip?: () => void
}

const CARD_W = 'min(19vw, 78px, 11.5dvh)'
/** Same height in every phase, so the table above never jumps. */
export const HAND_HEIGHT = `calc(${CARD_W} * 1.5 + 172px)`

function Seconds({ deadline }: { deadline: number }) {
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)))
    tick()
    const t = setInterval(tick, 250)
    return () => clearInterval(t)
  }, [deadline])
  if (left === null) return null
  return (
    <span className={`tabular-nums whitespace-nowrap text-sm font-bold ${left <= 10 ? 'text-[#C8443B]' : 'text-[#7C7461]'}`} aria-label={`Noch ${left} Sekunden`}>
      {left} s
    </span>
  )
}

/** The move the current selection stands for, and the hand it leads to. */
function chosen(view: RoundView, pick: Pick): { action: GoAction; label: string; hand: Card[] } | null {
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

export default function GoHand({ view, nameOf, pick, setPick, onAct, onSkip }: Props) {
  const me = view.players.find(p => p.id === view.me)
  if (!me) return null
  const mover = toMove(view)
  const myMove = mover === me.id

  if (me.out) {
    return (
      <div className="px-4 py-4 text-center">
        <p className="font-[family-name:var(--font-display)] text-xl font-bold text-[#23201A]">Du bist raus 🪦</p>
        <p className="text-sm text-[#7C7461] mt-1">
          {mover ? `${nameOf(mover)} ist dran.` : 'Schau den anderen zu, bis die Runde fertig ist.'}
        </p>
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
      <div className="px-3 pt-2 pb-3">
        <div className="flex items-center justify-between px-1">
          <p className="font-semibold text-[#23201A]">{seen ? 'Behalten oder in die Mitte?' : 'Du gibst. Sieh dir ein Päckchen an!'}</p>
          {view.deadline && <Seconds deadline={view.deadline} />}
        </div>
        {seen ? (
          <>
            <div className="mt-2 flex items-center justify-center gap-2">
              {seen.map((c, i) => (
                <div key={c} className="go-flip-in drop-shadow-md" style={{ width: CARD_W, aspectRatio: '2 / 3', animationDelay: `${i * 70}ms` }}><PlayingCard card={c} /></div>
              ))}
              <div className="ml-2 text-center">
                <p className="text-[11px] text-[#7C7461]">Wert</p>
                <p className="text-2xl font-extrabold text-[#2E6B3A] leading-tight">{scoreLabel(scoreHand(seen))}</p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={() => onAct({ type: 'keep' })} className="min-h-12 rounded-xl bg-[#2E6B3A] px-2 font-semibold text-white">Behalten</button>
              <button onClick={() => onAct({ type: 'lay' })} className="min-h-12 rounded-xl bg-[#B85C1E] px-2 font-semibold text-white">In die Mitte legen</button>
            </div>
            <p className="mt-1.5 text-center text-xs text-[#7C7461]">Legst du sie hin, spielst du mit dem anderen Päckchen.</p>
          </>
        ) : (
          <div className="mt-3 flex justify-center gap-8">
            {([0, 1] as const).map(k => (
              <button key={k} onClick={() => onAct({ type: 'look', packet: k })} aria-label={`Päckchen ${k + 1} ansehen`} className="relative active:scale-95 transition-transform" style={{ width: `calc(${CARD_W} + 20px)`, height: `calc(${CARD_W} * 1.5 + 10px)` }}>
                {[0, 1, 2].map(i => (
                  <span key={i} className="absolute drop-shadow" style={{ left: i * 10, top: i * 4, width: CARD_W, aspectRatio: '2 / 3' }}><PlayingCard card={null} /></span>
                ))}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  // ---- Normal play ----
  const canPlay = myMove && view.phase === 'turn'
  const choice = canPlay ? chosen(view, pick) : null
  const status =
    view.phase === 'dealer' ? `${nameOf(view.dealer)} gibt und wählt ein Päckchen.`
      : !mover ? 'Aufgedeckt!'
        : !myMove ? `${nameOf(mover)} ist dran.`
          : view.knockedBy ? `${nameOf(view.knockedBy)} hat geklopft: dein letzter Zug!` : 'Du bist dran!'

  const chip = (move: NonNullable<Pick['move']>, label: string) => {
    const error = canPlay ? whyNot(view, me, move as ActionType) : null
    const on = pick.move === move
    return (
      <button
        key={move}
        disabled={!canPlay}
        aria-disabled={!!error}
        aria-pressed={on}
        onClick={() => setPick(error ? { ...NO_PICK, hint: ERROR_TEXT[error] } : { ...NO_PICK, move: on ? null : move })}
        className={`min-h-11 flex-1 rounded-xl border px-1 text-[13px] font-semibold transition-colors ${
          on ? 'border-[#2E6B3A] bg-[#2E6B3A]/15 text-[#2E6B3A]' : 'border-[#E4D9BF] bg-[#FFFDF7] text-[#23201A]'
        } ${error || !canPlay ? 'opacity-45' : ''}`}
      >
        {label}
      </button>
    )
  }

  return (
    <div className="px-3 pt-2 pb-3">
      <div className="flex items-center justify-between px-1 h-6">
        <p className={`font-semibold truncate ${canPlay ? 'text-[#2E6B3A]' : 'text-[#7C7461]'}`} role="status">{status}</p>
        {myMove && view.deadline && <Seconds deadline={view.deadline} />}
      </div>

      <div className="mt-1.5 flex items-center justify-center gap-2">
        <div className="flex gap-2" data-go="hand" style={{ minHeight: `calc(${CARD_W} * 1.5)`, minWidth: `calc(${CARD_W} * 3 + 16px)` }}>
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
                className="rounded-[10%/7%] transition-[transform,box-shadow] duration-150"
                style={{
                  width: CARD_W, aspectRatio: '2 / 3',
                  transform: on ? 'translateY(-8px)' : undefined,
                  boxShadow: on ? '0 0 0 3px #D9A72E, 0 8px 14px rgba(0,0,0,0.3)' : '0 2px 5px rgba(0,0,0,0.25)',
                }}
              >
                <span key={c} className="block w-full h-full go-card-in"><PlayingCard card={c} /></span>
              </button>
            )
          })}
        </div>
        <div className="w-[74px] text-center shrink-0">
          <p className="text-[11px] text-[#7C7461] leading-none">Wert</p>
          <p className={`font-extrabold text-[#23201A] leading-tight ${view.score && view.score.kind !== 'farbe' && view.score.points > 30.5 ? 'text-lg' : 'text-2xl'}`}>
            {view.score ? scoreLabel(view.score) : '–'}
          </p>
          <div className="mt-1 flex justify-center"><Lives p={me} size={10} /></div>
        </div>
      </div>

      <div className="mt-2.5 flex gap-2">
        {chip('swapAll', 'Alle tauschen')}
        {view.knockedBy ? chip('stay', 'Behalten') : [chip('shove', 'Schieben'), chip('knock', 'Klopfen')]}
      </div>

      <button
        disabled={!choice}
        onClick={() => choice && onAct(choice.action)}
        className={`mt-2 w-full min-h-12 rounded-xl px-2 leading-tight font-semibold transition-colors ${choice ? 'bg-[#2E6B3A] text-white' : 'bg-[#EFE5CC] text-[#6E664F]'}`}
      >
        {choice ? (
          <>
            {choice.label}
            {(choice.action.type === 'swapOne' || choice.action.type === 'swapAll') && (
              <span className="block text-xs font-medium text-white/85">danach {scoreLabel(scoreHand(choice.hand))}</span>
            )}
          </>
        ) : (
          <span className="text-[13px] font-medium">
            {pick.hint ?? (canPlay ? 'Eine Handkarte und eine Karte der Mitte antippen' : 'Gleich geht es weiter')}
          </span>
        )}
      </button>
    </div>
  )
}
