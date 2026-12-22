/** Title line of both lobbies, with the switch between bots on this device and the online table. */
export function LobbyHeader({ mode, onBack, onSwitch }: { mode: 'bots' | 'online'; onBack: () => void; onSwitch?: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button onClick={onBack} aria-label="Zurück" className="h-10 w-10 text-2xl text-[#23201A]">‹</button>
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-extrabold tracking-tight text-[#23201A]">
        Schnauz <span className="text-[#2E6B3A]">Go</span>
      </h1>
      {onSwitch ? (
        <div className="ml-auto flex rounded-full bg-[#5B3F99]/10 p-0.5" role="group" aria-label="Spielart">
          {(['bots', 'online'] as const).map(m => (
            <button
              key={m}
              onClick={() => m !== mode && onSwitch()}
              aria-pressed={m === mode}
              className={`min-h-9 rounded-full px-3 text-xs font-semibold ${m === mode ? 'bg-[#5B3F99] text-white' : 'text-[#5B3F99]'}`}
            >
              {m === 'bots' ? 'Gegen Bots' : 'Online'}
            </button>
          ))}
        </div>
      ) : (
        <span className="ml-auto rounded-full bg-[#5B3F99]/10 px-2.5 py-1 text-xs font-semibold text-[#5B3F99]">{mode === 'bots' ? 'gegen Bots' : 'online'}</span>
      )}
    </div>
  )
}
