'use client'

import { useEffect, useRef, useState } from 'react'
import PlayerAvatar from '@/components/ui/PlayerAvatar'
import Portal from '@/components/ui/Portal'
import type { LoginResponse } from '@/lib/go/api'
import { serverText } from '@/lib/go/text'
import type { Player } from '@/types/database'

type Props = {
  player: Player
  login: (playerId: string, pin?: string, create?: boolean) => Promise<LoginResponse>
  onClose: () => void
}

/** Four digits: the profile's PIN, or a new one (typed twice) the first time. */
export default function PinDialog({ player, login, onClose }: Props) {
  const [step, setStep] = useState<'asking' | 'enter' | 'new' | 'repeat'>('asking')
  const [pin, setPin] = useState('')
  const [first, setFirst] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let gone = false
    void login(player.id).then(r => {
      if (gone || r.ok) return
      if (r.error === 'noPin') setStep('new')
      else {
        setStep('enter')
        if (r.error !== 'pinExists') setMessage(serverText(r.error))
      }
    })
    return () => { gone = true }
  }, [login, player.id])

  useEffect(() => input.current?.focus(), [step])

  async function submit(value: string) {
    if (step === 'new') {
      setFirst(value)
      setPin('')
      setMessage(null)
      return setStep('repeat')
    }
    if (step === 'repeat' && value !== first) {
      setPin('')
      setStep('new')
      return setMessage('Die beiden PINs waren verschieden. Fang nochmal an.')
    }
    setBusy(true)
    const r = await login(player.id, value, step === 'repeat')
    setBusy(false)
    if (r.ok) return onClose()
    setPin('')
    if (r.error === 'noPin') setStep('new')
    if (r.error === 'pinExists') setStep('enter')
    const minutes = r.lockedUntil ? Math.max(1, Math.ceil((r.lockedUntil - r.now) / 60_000)) : 0
    setMessage(
      r.error === 'wrongPin' ? `Falsche PIN. Noch ${r.left} ${r.left === 1 ? 'Versuch' : 'Versuche'}.`
        : r.error === 'pinLocked' ? `Zu viele falsche Versuche. Probier es in ${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'} wieder.`
          : serverText(r.error)
    )
    input.current?.focus()
  }

  return (
    <Portal>
      <div className="fixed inset-0 z-[95] flex items-start justify-center bg-black/75 px-6 pt-[12dvh]" onClick={onClose}>
        <div className="w-full max-w-xs rounded-3xl bg-[#FBF6EA] p-5 text-center" onClick={e => e.stopPropagation()} role="dialog" aria-label={`Anmelden als ${player.name}`}>
          <div className="flex justify-center"><PlayerAvatar name={player.name} avatarUrl={player.avatar_url} size={64} /></div>
          <h2 className="mt-2 font-[family-name:var(--font-display)] text-xl font-bold text-[#23201A]">{player.name}</h2>
          <p className="mt-1 text-sm text-[#5F5746]">
            {step === 'asking' ? 'Einen Moment …' : step === 'enter' ? 'Gib deine PIN ein.' : step === 'new' ? 'Lege eine PIN aus vier Ziffern fest. Damit spielt nur du unter deinem Namen.' : 'Gib die PIN noch einmal ein.'}
          </p>
          <input
            ref={input}
            value={pin}
            onChange={e => {
              const v = e.target.value.replace(/\D/g, '').slice(0, 4)
              setPin(v)
              if (v.length === 4 && !busy) void submit(v)
            }}
            disabled={busy || step === 'asking'}
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            aria-label="PIN"
            className="mt-3 w-44 rounded-2xl border-2 border-[#E4D9BF] bg-[#FFFDF7] py-3 pl-4 text-center text-3xl font-bold tracking-[0.5em] text-[#23201A] outline-none focus:border-[#2E6B3A] disabled:opacity-50"
          />
          <p className="mt-2 min-h-10 text-sm font-medium text-[#B3261E]" role="alert">{message}</p>
          <button onClick={onClose} className="min-h-11 w-full rounded-xl border border-[#E4D9BF] bg-[#FFFDF7] text-sm font-semibold text-[#23201A]">Abbrechen</button>
        </div>
      </div>
    </Portal>
  )
}
