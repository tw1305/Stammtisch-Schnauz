'use client'

import Portal from '@/components/ui/Portal'
import type { GoOptions } from '@/hooks/useLocalGo'
import { SCENARIOS, type Scenario } from '@/lib/go/scenarios'

type Props = {
  options: GoOptions
  setOptions: (o: Partial<GoOptions>) => void
  autoplay: boolean
  setAutoplay: (on: boolean) => void
  /** False once the round is over. */
  running: boolean
  onScenario: (s: Scenario) => void
  onClose: () => void
}

export function Choice<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-xl border border-[#E4D9BF] bg-[#FFFDF7] p-0.5">
      {options.map(o => (
        <button
          key={o.id}
          onClick={() => onChange(o.id)}
          aria-pressed={value === o.id}
          className={`min-h-10 flex-1 rounded-[10px] px-2 text-sm font-semibold transition-colors ${value === o.id ? 'bg-[#2E6B3A] text-white' : 'text-[#7C7461]'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function BotOptions({ options, setOptions }: Pick<Props, 'options' | 'setOptions'>) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <div>
        <p className="mb-1 text-xs font-medium text-[#7C7461]">Bots spielen</p>
        <Choice value={options.level} options={[{ id: 'einfach', label: 'Einfach' }, { id: 'normal', label: 'Normal' }]} onChange={level => setOptions({ level })} />
      </div>
      <div>
        <p className="mb-1 text-xs font-medium text-[#7C7461]">Tempo</p>
        <Choice value={options.turbo ? 'turbo' : 'normal'} options={[{ id: 'normal', label: 'Normal' }, { id: 'turbo', label: 'Turbo' }]} onChange={v => setOptions({ turbo: v === 'turbo' })} />
      </div>
    </div>
  )
}

export default function GoTestPanel({ options, setOptions, autoplay, setAutoplay, running, onScenario, onClose }: Props) {
  return (
    <Portal>
      <div className="fixed inset-0 z-[95] flex items-end justify-center bg-black/75" onClick={onClose}>
        <div className="flex max-h-[85dvh] w-full max-w-md flex-col rounded-t-3xl bg-[#FBF6EA] px-4 pt-4 pb-safe" onClick={e => e.stopPropagation()} role="dialog" aria-label="Testpanel">
          <div className="flex items-center justify-between">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-bold text-[#23201A]">🧪 Testpanel</h2>
            <button onClick={onClose} aria-label="Schließen" className="h-10 w-10 text-xl text-[#7C7461]">✕</button>
          </div>
          <div className="mt-1"><BotOptions options={options} setOptions={setOptions} /></div>
          <button
            disabled={!running}
            onClick={() => {
              setAutoplay(!autoplay)
              onClose()
            }}
            className="mt-2.5 min-h-11 shrink-0 rounded-xl border border-[#5B3F99]/40 bg-[#5B3F99]/10 text-sm font-semibold text-[#5B3F99] disabled:opacity-40"
          >
            {autoplay ? '⏸ Ich spiele wieder selbst' : '⏩ Runde automatisch zu Ende spielen'}
          </button>
          <p className="mt-3 mb-1.5 text-xs font-medium text-[#7C7461]">Situation starten (ersetzt die laufende Runde)</p>
          <div className="min-h-0 overflow-y-auto pb-4">
            <div className="grid grid-cols-2 gap-2">
              {SCENARIOS.map(s => (
                <button
                  key={s.id}
                  onClick={() => {
                    onScenario(s)
                    onClose()
                  }}
                  className="min-h-12 rounded-xl border border-[#E4D9BF] bg-[#FFFDF7] px-3 py-2 text-left text-sm font-semibold leading-tight text-[#23201A]"
                >
                  {s.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Portal>
  )
}
