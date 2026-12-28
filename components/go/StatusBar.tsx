'use client'

import { useEffect, useRef } from 'react'
import { TURN_MS } from '@/lib/go/rules'
import { BAR_H } from '@/lib/go/table-layout'
import type { Headline } from './headline'
import { clockColor, useSeconds } from './useSeconds'

/** My time left as a big number; stands still during a break. */
function MyClock({ deadline, pausedLeft }: { deadline: number | null; pausedLeft: number | null }) {
  const running = useSeconds(deadline)
  const left = pausedLeft === null ? running : Math.ceil(pausedLeft / 1000)
  if (left === null) return null
  return (
    <span
      className={`flex h-9 min-w-[50px] items-center justify-center rounded-full px-1.5 text-xl font-black leading-none tabular-nums text-white shadow ${pausedLeft === null && left <= 10 ? 'go-hurry' : ''}`}
      style={{ background: clockColor(left) }}
      role="timer"
      aria-label={`Noch ${left} Sekunden`}
    >
      {left}<span className="ml-0.5 text-xs font-bold">s</span>
    </span>
  )
}

/** The time as a strip along the lower edge of the bar. */
function ClockStrip({ deadline }: { deadline: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const left = useSeconds(deadline)
  useEffect(() => {
    const anim = ref.current?.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: TURN_MS, fill: 'forwards' })
    if (anim) anim.currentTime = Math.max(0, TURN_MS - (deadline - Date.now()))
    return () => anim?.cancel()
  }, [deadline])
  return <span ref={ref} aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1.5 origin-left transition-colors duration-500" style={{ background: clockColor(left ?? 30) }} />
}

type Props = {
  action: Headline | null
  /** Set when it's my move: what I'm asked to do. The last action then follows below in its colour. */
  prompt: string | null
  /** Next step, e.g. of a swap. */
  hint: string | null
  /** Why what I have just tried isn't possible right now. */
  blocked: string | null
  paused: boolean
  value: string | null
  lives?: React.ReactNode
  deadline: number | null
  pausedLeft: number | null
  pauseButton: React.ReactNode
}

/** Bar between table and hand: what is happening, in the colour of the move, with my clock and my cards' value. */
export default function StatusBar({ action, prompt, hint, blocked, paused, value, lives, deadline, pausedLeft, pauseButton }: Props) {
  const mine = prompt !== null
  const note = hint ?? (paused ? 'Pause' : null)
  return (
    <div
      className={`relative flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden text-left rounded-2xl border-2 pl-3 pr-1.5 shadow-lg transition-colors duration-300 ${mine ? 'border-[#1E7A35] bg-[#F3FBEF] pb-1.5' : 'border-white/70 text-white'}`}
      style={{ height: BAR_H, background: mine ? undefined : (action?.color ?? '#5A4A30') }}
    >
      <div className="min-w-0 flex-1" role="status" aria-live="polite">
        {blocked ? (
          <p className={`line-clamp-2 text-[13px] font-bold leading-tight ${mine ? 'text-[#A3192B]' : ''}`}>{blocked}</p>
        ) : mine ? (
          <>
            <p className="truncate text-[17px] font-extrabold leading-tight text-[#1E7A35] max-[379px]:text-[15px]">{prompt}</p>
            {note
              ? <p className="truncate text-xs font-bold leading-tight text-[#23201A]">{note}</p>
              : action && (
                <p key={action.seq} className="go-announce w-fit max-w-full truncate rounded-full px-2 py-[2px] text-[11px] font-bold leading-none text-white" style={{ background: action.color }}>
                  {action.text}
                </p>
              )}
          </>
        ) : (
          <div key={action?.seq} className="go-announce">
            <p className="line-clamp-2 text-[15px] font-extrabold leading-tight">{action?.text}</p>
            {(note || action?.sub) && <p className="mt-0.5 truncate text-xs font-semibold leading-tight text-white/90">{note ?? action?.sub}</p>}
          </div>
        )}
      </div>
      {mine && <MyClock deadline={deadline} pausedLeft={pausedLeft} />}
      {pauseButton}
      {(value || lives) && (
        <div className="flex min-w-[46px] shrink-0 flex-col items-center gap-[3px] rounded-xl bg-[#FFFDF7] px-1.5 py-[3px] text-[#23201A]">
          {value && (
            <p className="flex flex-col items-center whitespace-nowrap leading-none">
              <span className="text-[10px] font-medium leading-none text-[#5F5746]">Wert</span><span className={`font-extrabold ${/^\d/.test(value) ? 'text-lg leading-none' : 'text-sm leading-none'}`}>{value}</span>
            </p>
          )}
          {lives}
        </div>
      )}
      {mine && deadline && <ClockStrip deadline={deadline} />}
    </div>
  )
}
