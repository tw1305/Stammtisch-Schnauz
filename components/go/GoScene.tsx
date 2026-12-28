import Snowfall from '@/components/ui/Snowfall'
import { SNOWING } from '@/lib/table-scene'

/**
 * The table as seen from my chair: wood over almost the whole screen, its far edge curved, with a
 * little of the winter evening around it. The wood is drawn by scripts/draw-table.mjs.
 */
export default function GoScene() {
  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden="true" style={{ background: 'radial-gradient(120% 60% at 50% 0%, #44548A 0%, #26315C 45%, #161D3A 100%)' }}>
      {/* Warm lanterns left and right behind the table */}
      <div className="absolute inset-0" style={{ background: 'radial-gradient(90px 90px at 5% 26px, rgba(255,190,90,0.75), transparent), radial-gradient(90px 90px at 95% 26px, rgba(255,190,90,0.75), transparent)' }} />
      {/* Snow on the table's edge */}
      <div className="absolute -inset-x-[9%] top-[15px] h-[330px]" style={{ borderRadius: '50% 50% 0 0 / 150px 150px 0 0', background: 'linear-gradient(#F4F8FF, #BFD0EC 40px)', boxShadow: '0 -6px 26px rgba(160,190,255,0.35)' }} />
      <div
        className="absolute -inset-x-[8%] -bottom-6 top-6 bg-cover bg-top"
        style={{ borderRadius: '50% 50% 0 0 / 148px 148px 0 0', backgroundImage: 'url(/table-top.webp)', boxShadow: 'inset 0 0 0 7px #4A2911, inset 0 0 0 9px #C08A52, inset 0 12px 30px 8px rgba(20,8,0,0.6)' }}
      >
        {/* Candlelight in the middle, darker towards the edges */}
        <div className="absolute inset-0" style={{ borderRadius: 'inherit', background: 'radial-gradient(70% 38% at 50% 40%, rgba(255,205,120,0.34), rgba(255,190,100,0.08) 60%, transparent), linear-gradient(transparent 62%, rgba(18,8,0,0.45))' }} />
      </div>
      {SNOWING && <Snowfall />}
    </div>
  )
}
