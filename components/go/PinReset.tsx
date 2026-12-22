'use client'

import { useState } from 'react'
import { resetPin } from '@/hooks/useServerGo'
import { serverText } from '@/lib/go/text'
import { loadPlayers } from '@/lib/stats'
import { createClient } from '@/lib/supabase/client'
import type { Player } from '@/types/database'

/** Forgotten Schnauz Go PIN: whoever knows the admin code can delete it (settings). */
export default function PinReset() {
  const [players, setPlayers] = useState<Player[] | null>(null)
  const [playerId, setPlayerId] = useState('')
  const [code, setCode] = useState('')
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function open() {
    const all = await loadPlayers(createClient()).catch(() => [])
    setPlayers(all.filter(p => p.is_active))
  }

  if (!players) {
    return (
      <button onClick={open} className="h-10 w-full rounded-xl border border-[#E4D9BF] bg-[#FFFDF7] text-sm font-medium text-[#23201A]">
        Schnauz Go: PIN zurücksetzen
      </button>
    )
  }
  return (
    <form
      onSubmit={async e => {
        e.preventDefault()
        setBusy(true)
        const error = await resetPin(playerId, code)
        setBusy(false)
        setCode('')
        const name = players.find(p => p.id === playerId)?.name ?? ''
        setMessage(error ? { ok: false, text: serverText(error) } : { ok: true, text: `${name} kann jetzt eine neue PIN festlegen.` })
      }}
      className="space-y-2 rounded-xl border border-[#E4D9BF] bg-[#FFFDF7] p-3"
    >
      <p className="text-sm font-medium text-[#23201A]">Schnauz Go: PIN zurücksetzen</p>
      <select value={playerId} onChange={e => setPlayerId(e.target.value)} aria-label="Spieler" className="h-11 w-full rounded-lg border border-[#E4D9BF] bg-white px-2 text-[#23201A]">
        <option value="">Spieler wählen</option>
        {players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <input value={code} onChange={e => setCode(e.target.value)} type="password" autoComplete="off" placeholder="Admin-Code" aria-label="Admin-Code" className="h-11 w-full rounded-lg border border-[#E4D9BF] bg-white px-3 text-[#23201A]" />
      <button disabled={!playerId || !code || busy} className="h-11 w-full rounded-lg bg-[#2E6B3A] text-sm font-semibold text-white disabled:opacity-40">PIN löschen</button>
      {message && <p role="status" className={`text-sm font-medium ${message.ok ? 'text-[#1E7A35]' : 'text-[#B3261E]'}`}>{message.text}</p>}
    </form>
  )
}
