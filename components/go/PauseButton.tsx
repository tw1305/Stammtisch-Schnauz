/** Test mode: stops the clock for everybody at the table. Kept small on purpose, so nothing of the screen is covered. */
export default function PauseButton({ paused, onPause }: { paused: boolean; onPause: (on: boolean) => void }) {
  return (
    <button
      onClick={() => onPause(!paused)}
      aria-label={paused ? 'Weiterspielen' : 'Spiel anhalten'}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${paused ? 'border-[#5B3F99] bg-[#5B3F99] text-white' : 'border-[#5B3F99]/40 bg-[#5B3F99]/10 text-[#5B3F99]'}`}
    >
      <svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true">
        {paused ? <path d="M3 1.500v11l9-5.500z" /> : <path d="M2.500 1.500h3v11h-3zM8.500 1.500h3v11h-3z" />}
      </svg>
    </button>
  )
}
