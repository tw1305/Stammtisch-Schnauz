'use client'

import { useEffect, useRef, useState } from 'react'
import PlayerAvatar from '@/components/ui/PlayerAvatar'
import Portal from '@/components/ui/Portal'
import type { ChatMessage } from '@/lib/go/api'
import { EMOJIS, MESSAGE_MAX } from '@/lib/go/config'
import type { Player } from '@/types/database'

export function IconButton({ icon, label, dot = false, onClick }: { icon: string; label: string; dot?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} aria-label={label} className="relative h-9 w-9 shrink-0 rounded-full border border-[#E4D9BF] bg-[#FFFDF7] text-base">
      {icon}
      {dot && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-[#F4ECDA] bg-[#D11F1F]" />}
    </button>
  )
}

/** The eight emojis, just below the header. */
export function EmojiBar({ onPick, onClose }: { onPick: (emoji: string) => void; onClose: () => void }) {
  return (
    <div className="absolute inset-0 z-[62]" onClick={onClose}>
      <div className="mx-auto mt-12 flex w-fit max-w-[calc(100%-16px)] gap-0.5 rounded-2xl border border-[#E4D9BF] bg-[#FBF6EA] p-1.5 shadow-xl" role="group" aria-label="Emoji senden" onClick={e => e.stopPropagation()}>
        {EMOJIS.map(e => (
          <button key={e} onClick={() => onPick(e)} aria-label={`${e} senden`} className="h-11 w-10 rounded-xl text-[26px] leading-none transition-transform active:scale-125">{e}</button>
        ))}
      </div>
    </div>
  )
}

const time = (at: number) => new Date(at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })

/** Text chat of the table. Sits at the top, so the phone's keyboard doesn't cover it. */
export function ChatPanel({ messages, me, players, onSend, onClose }: {
  messages: ChatMessage[]
  me: string
  players: Map<string, Player>
  /** False: not sent, the text stays in the field. */
  onSend: (text: string) => Promise<boolean>
  onClose: () => void
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [messages.length])

  return (
    <Portal>
      <div className="fixed inset-0 z-[93] bg-black/60 px-3 pt-10" onClick={onClose}>
        <div className="mx-auto flex h-[52dvh] w-full max-w-md flex-col rounded-3xl bg-[#FBF6EA] p-3" onClick={e => e.stopPropagation()} role="dialog" aria-label="Chat am Tisch">
          <div className="flex items-center justify-between pl-2">
            <h2 className="font-[family-name:var(--font-display)] text-lg font-bold text-[#23201A]">💬 Chat am Tisch</h2>
            <button onClick={onClose} aria-label="Chat schließen" className="h-10 w-10 text-xl text-[#5F5746]">✕</button>
          </div>
          <ul ref={list} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-1 py-1" aria-live="polite">
            {messages.length === 0 && <li className="pt-6 text-center text-sm text-[#7C7461]">Noch nichts geschrieben. Wird der Tisch geschlossen, ist der Chat weg.</li>}
            {messages.map(m => {
              const p = players.get(m.playerId)
              const mine = m.playerId === me
              return (
                <li key={m.id} className={`flex items-end gap-1.5 ${mine ? 'flex-row-reverse' : ''}`}>
                  {!mine && <PlayerAvatar name={p?.name ?? '?'} avatarUrl={p?.avatar_url} size={26} />}
                  <div className={`max-w-[78%] rounded-2xl px-3 py-1.5 ${mine ? 'bg-[#2E6B3A] text-white' : 'border border-[#E4D9BF] bg-[#FFFDF7] text-[#23201A]'}`}>
                    <p className={`text-[11px] font-semibold leading-tight ${mine ? 'text-white/85' : 'text-[#5F5746]'}`}>{mine ? 'Du' : (p?.name ?? '?')} · {time(m.at)}</p>
                    <p className="whitespace-pre-wrap text-[15px] leading-snug [overflow-wrap:anywhere]">{m.body}</p>
                  </div>
                </li>
              )
            })}
          </ul>
          <form
            className="mt-2 flex gap-2"
            onSubmit={async e => {
              e.preventDefault()
              const body = text.trim()
              if (!body || busy) return
              setBusy(true)
              if (await onSend(body)) setText('')
              setBusy(false)
            }}
          >
            <input
              value={text}
              onChange={e => setText(e.target.value)}
              maxLength={MESSAGE_MAX}
              placeholder="Nachricht"
              aria-label="Nachricht"
              autoComplete="off"
              enterKeyHint="send"
              className="h-12 min-w-0 flex-1 rounded-xl border border-[#E4D9BF] bg-white px-3 text-base text-[#23201A] outline-none focus:border-[#2E6B3A]"
            />
            <button disabled={!text.trim() || busy} className="h-12 rounded-xl bg-[#2E6B3A] px-4 font-semibold text-white disabled:opacity-40">Senden</button>
          </form>
        </div>
      </div>
    </Portal>
  )
}
