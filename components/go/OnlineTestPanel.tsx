'use client'

import Portal from '@/components/ui/Portal'
import type { ServerGo } from '@/hooks/useServerGo'
import type { CommandInput } from '@/lib/go/api'

const BUTTON = 'min-h-12 w-full rounded-xl border px-3 text-sm font-semibold disabled:opacity-40'

/** Online table in test mode: lose the connection on purpose, set the bots, throw the table away. */
export default function OnlineTestPanel({ go, send, onClose }: { go: ServerGo; send: (c: CommandInput) => void; onClose: () => void }) {
  const { table, me, cut } = go
  const seated = !!table?.seats.some(s => s.playerId === me)
  return (
    <Portal>
      <div className="fixed inset-0 z-[95] flex items-end justify-center bg-black/75" onClick={onClose}>
        <div className="w-full max-w-md space-y-2 rounded-t-3xl bg-[#FBF6EA] px-4 pt-4 pb-6" onClick={e => e.stopPropagation()} role="dialog" aria-label="Testpanel">
          <div className="flex items-center justify-between">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-bold text-[#23201A]">🧪 Testpanel</h2>
            <button onClick={onClose} aria-label="Schließen" className="h-10 w-10 text-xl text-[#7C7461]">✕</button>
          </div>
          <button onClick={() => { go.setCut(!cut); onClose() }} className={`${BUTTON} border-[#5B3F99]/40 bg-[#5B3F99]/10 text-[#5B3F99]`}>
            {cut ? '🔌 Wieder verbinden' : '✂️ Verbindung trennen'}
          </button>
          <p className="px-1 text-xs leading-snug text-[#5F5746]">
            Getrennt hört und schickt dieses Gerät nichts mehr, als wäre das Handy ohne Netz. Die anderen spielen weiter, deine Züge macht die Uhr.
          </p>
          {seated && (
            <>
              <button disabled={cut} onClick={() => send({ cmd: 'level', level: table!.level === 'normal' ? 'einfach' : 'normal' })} className={`${BUTTON} border-[#E4D9BF] bg-[#FFFDF7] text-[#23201A]`}>
                Bots spielen: {table!.level === 'normal' ? 'Normal' : 'Einfach'} (umschalten)
              </button>
              <button
                disabled={cut}
                onClick={() => {
                  if (!confirm('Test-Tisch für alle löschen? Eine laufende Runde wird abgebrochen.')) return
                  send({ cmd: 'close' })
                  onClose()
                }}
                className={`${BUTTON} border-[#C8443B]/40 bg-[#FFFDF7] text-[#B3261E]`}
              >
                🗑️ Test-Tisch löschen
              </button>
            </>
          )}
        </div>
      </div>
    </Portal>
  )
}
