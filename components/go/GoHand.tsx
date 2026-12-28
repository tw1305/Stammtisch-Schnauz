'use client'

import { cardName, scoreHand, scoreLabel, type Card } from '@/lib/go/cards'
import { toMove, whyNot, type GoAction } from '@/lib/go/engine'
import { BAR_H, MY_AVATAR } from '@/lib/go/table-layout'
import { ERROR_TEXT } from '@/lib/go/text'
import type { RoundView } from '@/lib/go/view'
import { Lives } from './GoTable'
import { headline } from './headline'
import { MOVE_COLOR, isThrown, type Move } from './moves'
import PlayingCard, { CARD_RADIUS, CARD_RATIO } from './PlayingCard'
import StatusBar from './StatusBar'

/** One card of a swap already tapped; tapping the second one plays it. */
export type Pick = { hand: number | null; mid: number | null; hint: string | null }
export const NO_PICK: Pick = { hand: null, mid: null, hint: null }

type Props = {
  view: RoundView
  nameOf: (id: string) => string
  pick: Pick
  onTapHand: (i: number) => void
  /** Plays at once: "Was liegt, des bappt". */
  onAct: (a: GoAction) => void
  /** A grey button was tapped: says why it doesn't work. */
  onBlocked: (reason: string) => void
  /** My move is on its way to the server. */
  busy: boolean
  /** The clock stands still with so many ms left; nothing can be played then. */
  pausedLeft: number | null
  /** Small button beside the clock (test mode). */
  pauseButton: React.ReactNode
  /** I'm out: play the rest quickly (against bots only). */
  onSkip?: () => void
}

const CARD_W = 'min(31vw, 134px, 18dvh - 31px)'
const CARD_H = `calc(${CARD_W} * ${CARD_RATIO})`
/** The lower edge of the hand disappears behind the buttons, as if I were holding it. */
const FAN_H = `calc(${CARD_W} * ${CARD_RATIO} * 0.92 + 8px)`
const CARD_BOX: React.CSSProperties = { width: CARD_W, height: CARD_H, borderRadius: CARD_RADIUS }
const BUTTON_H = 'clamp(44px, 6.6dvh, 58px)'
/** Same height in every phase, so the table above never jumps. */
export const HAND_HEIGHT = `calc(${FAN_H} + ${BUTTON_H} + ${BAR_H + 36}px)`

const FAN_ANGLE = 8
/** Place of card `i` of three in the fan. */
const fanStyle = (i: number, lifted = false): React.CSSProperties => ({
  ...CARD_BOX,
  position: 'absolute', left: '50%', top: 8, marginLeft: `calc(${CARD_W} / -2)`, transformOrigin: '50% 100%',
  transform: `translate(calc(${CARD_W} * ${(i - 1) * 0.76}), calc(${CARD_W} * ${(i === 1 ? 0 : 0.05) - (lifted ? 0.13 : 0)})) rotate(${(i - 1) * FAN_ANGLE}deg)`,
})

/** The three cards in my hand, fanned out in front of me. */
function Fan({ cards, picked, hidden, onTap, label }: { cards: Card[]; picked?: number | null; hidden?: boolean; onTap?: (i: number) => void; label: string }) {
  return (
    // Clipped only at the bottom, so lifted cards and shadows stay whole.
    <div className="relative" data-go="hand" style={{ height: FAN_H, clipPath: 'inset(-60px -60px -20px -60px)' }}>
      {cards.map((c, i) => (
        <button
          key={i}
          data-go={`own-${i}`}
          data-angle={(i - 1) * FAN_ANGLE}
          aria-pressed={picked === i}
          aria-label={`${label}: ${cardName(c)}`}
          onClick={() => onTap?.(i)}
          className="transition-transform duration-150"
          style={{ ...fanStyle(i, picked === i), visibility: hidden ? 'hidden' : undefined, boxShadow: picked === i ? '0 0 0 4px #FFC93C, 0 0 22px 6px rgba(255,201,60,0.7)' : undefined }}
        >
          <span key={c} data-card className="relative block h-full w-full" style={{ borderRadius: CARD_RADIUS, boxShadow: '0 4px 14px rgba(0,0,0,0.5)' }}><PlayingCard card={c} /></span>
        </button>
      ))}
    </div>
  )
}

function MoveButton({ color, off, onClick, children }: { color: string; off: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      aria-disabled={off}
      onClick={onClick}
      className={`flex-1 rounded-2xl border-2 px-1 text-[15px] font-bold leading-tight text-white transition-[transform,filter] ${off ? 'border-white/25' : 'border-white/80 shadow-lg active:scale-95'}`}
      // Grey means: not now. Solid, because the wood behind it would make a faded button hard to read.
      style={{ height: BUTTON_H, background: off ? '#6E675C' : color, color: off ? '#E3DDD0' : undefined }}
    >
      {children}
    </button>
  )
}

export default function GoHand({ view, nameOf, pick, onTapHand, onAct, onBlocked, busy, pausedLeft, pauseButton, onSkip }: Props) {
  const paused = pausedLeft !== null
  const me = view.players.find(p => p.id === view.me)
  const mover = toMove(view)
  const bar = { action: headline(view, nameOf), hint: null, blocked: pick.hint, paused, pausedLeft, pauseButton }
  // My portrait belongs to the table (GoTable) and sits in the gap on the left.
  const line = (content: React.ReactNode) => <div className="flex" style={{ paddingLeft: me ? MY_AVATAR + 21 : 0 }}>{content}</div>

  if (!me || me.out) {
    return (
      <div className="px-2.5 pt-1.5 pb-4 text-center text-white" style={{ textShadow: '0 1px 4px #000' }}>
        {line(<StatusBar {...bar} prompt={null} value={null} deadline={null} />)}
        <p className="mt-8 font-[family-name:var(--font-display)] text-2xl font-bold">{me ? 'Du bist raus 🪦' : 'Du schaust zu 👀'}</p>
        <p className="mt-1 text-sm">{me ? 'Schau den anderen zu, bis die Runde fertig ist.' : 'Dazusetzen kannst du dich nach der Runde.'}</p>
        {onSkip && me && (
          <button onClick={onSkip} className="mt-4 rounded-xl border border-white/70 bg-[#FFFDF7] px-4 py-2.5 text-sm font-semibold text-[#23201A]" style={{ textShadow: 'none' }}>
            ⏩ Schnell zu Ende spielen
          </button>
        )}
      </div>
    )
  }
  const myMove = mover === me.id
  const lives = <Lives p={me} size={12} narrow />

  // ---- Dealer's choice ----
  if (view.phase === 'dealer' && myMove) {
    const seen = view.packets!.seen
    const off = paused || busy
    const act = (a: GoAction) => (paused ? onBlocked(ERROR_TEXT_PAUSED) : onAct(a))
    return (
      <div className="px-2.5 pt-1.5 pb-2.5">
        {line(<StatusBar {...bar} hint={seen ? 'Behalten oder hinlegen?' : 'Kartenstapel antippen'} action={null} prompt="Du gibst!" value={seen && scoreLabel(scoreHand(seen))} lives={lives} deadline={view.deadline} />)}
        {seen ? (
          <>
            <div className="go-flip-in mt-2.5"><Fan cards={seen} label="Karte im Stapel" /></div>
            <div className="relative z-10 mt-2 flex gap-2">
              <MoveButton color="#2E6B3A" off={off} onClick={() => act({ type: 'keep' })}>Behalten</MoveButton>
              <MoveButton color="#A35A00" off={off} onClick={() => act({ type: 'lay' })}>In die Mitte legen</MoveButton>
            </div>
          </>
        ) : (
          <div className="mt-4 flex justify-center gap-7">
            {([0, 1] as const).map(k => (
              <button key={k} aria-disabled={off} onClick={() => act({ type: 'look', packet: k })} aria-label={`Kartenstapel ${k + 1} ansehen`} className="relative transition-transform active:scale-95" style={{ width: `calc(${CARD_W} + 16px)`, height: `calc(${CARD_H} + 10px)` }}>
                {[0, 1, 2].map(i => (
                  <span key={i} className="absolute" style={{ ...CARD_BOX, left: i * 8, top: i * 5, boxShadow: '0 3px 9px rgba(0,0,0,0.55)' }}><PlayingCard card={null} /></span>
                ))}
              </button>
            ))}
          </div>
        )}
      </div>
    )
  }

  // ---- Normal play ----
  const canPlay = myMove && view.phase === 'turn' && !paused
  // Feuer or Schnauz: my cards have just been thrown into the middle.
  const thrown = isThrown(view.result) && view.result!.by.includes(me.id)
  const prompt = !myMove || view.phase !== 'turn' ? null : view.knockedBy ? 'Letzter Zug!' : 'Du bist dran!'
  const step = pick.hand !== null ? 'Karte der Mitte antippen' : pick.mid !== null ? 'Deine Karte antippen' : null

  const button = (move: Exclude<Move, 'swapOne'>, label: string) => {
    const error = canPlay ? whyNot(view, me, move) : null
    const reason = paused ? ERROR_TEXT_PAUSED : !myMove ? (mover ? `${nameOf(mover)} ist dran.` : 'Gleich geht es weiter.') : error && ERROR_TEXT[error]
    return <MoveButton key={move} color={MOVE_COLOR[move]} off={!!reason || busy} onClick={() => (reason ? onBlocked(reason) : onAct({ type: move }))}>{label}</MoveButton>
  }

  return (
    <div className="px-2.5 pt-1.5 pb-2.5">
      {line(<StatusBar {...bar} hint={step} prompt={prompt} value={view.score && !thrown ? scoreLabel(view.score) : null} lives={lives} deadline={myMove ? view.deadline : null} />)}
      <div className="mt-2.5">
        <Fan cards={view.hand} picked={pick.hand} hidden={thrown} onTap={onTapHand} label="Deine Karte" />
      </div>
      <div className="relative z-10 mt-2 flex gap-2">
        {button('swapAll', 'Alle tauschen')}
        {view.knockedBy ? button('stay', 'Behalten') : [button('shove', 'Schieben'), button('knock', 'Klopfen')]}
      </div>
    </div>
  )
}

const ERROR_TEXT_PAUSED = 'Das Spiel ist angehalten.'
