/**
 * Light, endless snowfall over the table scene, behind players and cards. Only transforms are
 * animated, so it costs hardly any battery. Off when animations are switched off (globals.css).
 */
const FLAKES = Array.from({ length: 34 }, (_, i) => {
  // Fixed, evenly scattered values: no jump when the page renders again.
  const r = (k: number) => ((i + 1) * k) % 1
  const near = i % 4 === 0
  return {
    left: `${(r(0.618034) * 100).toFixed(1)}%`,
    size: near ? 5 + r(0.37) * 3 : 2 + r(0.71) * 2,
    opacity: near ? 0.85 : 0.6,
    fall: (near ? 9 : 14) + r(0.43) * 6,
    start: -r(0.7548) * 20,
    sway: 5 + r(0.29) * 4,
  }
})

export default function Snowfall() {
  return (
    <div className="snowfall pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span key={i} className="snow-fall absolute inset-y-0" style={{ left: f.left, width: f.size, animationDuration: `${f.fall}s`, animationDelay: `${f.start}s` }}>
          <span className="snow-sway block rounded-full bg-white" style={{ width: f.size, height: f.size, opacity: f.opacity, animationDuration: `${f.sway}s`, animationDelay: `${f.start}s`, boxShadow: '0 0 4px rgba(255,255,255,0.7)' }} />
        </span>
      ))}
    </div>
  )
}
