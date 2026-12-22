'use client'

import PlayerAvatar from '@/components/ui/PlayerAvatar'
import type { GoEvent } from '@/lib/go/engine'
import type { RoundView } from '@/lib/go/view'
import type { Player } from '@/types/database'
import { MOVE_COLOR } from './moves'

type Headline = { seq: number; player: string | null; title: string; note?: string; color: string }

const NEUTRAL = '#4A3F2C'

/** What has just happened (never which cards: watching the table is part of the game), in the words you would say at the table. `me` is "du". */
function headline(view: RoundView, nameOf: (id: string) => string): Headline | null {
  const e = view.log.findLast((x): x is Exclude<GoEvent, { type: 'roundEnd' }> => x.type !== 'roundEnd')
  if (!e) return null
  const mine = 'player' in e && e.player === view.me
  const say = (du: string, other: string) => (mine ? du : other)
  const base = { seq: e.seq, player: 'player' in e ? e.player : null }
  const knocked = view.knockedBy && !('player' in e && e.player === view.knockedBy)
    ? `✊ ${view.knockedBy === view.me ? 'Du hast' : `${nameOf(view.knockedBy)} hat`} geklopft`
    : undefined
  switch (e.type) {
    case 'deal': return { ...base, player: e.dealer, title: e.dealer === view.me ? 'Du gibst' : 'gibt', note: `Blatt ${e.handNo}`, color: NEUTRAL }
    case 'look': return { ...base, title: say('Du schaust', 'schaut'), note: 'in einen Kartenstapel', color: NEUTRAL }
    case 'decide': return { ...base, title: e.kept ? say('Du behältst', 'behält') : say('Du legst hin', 'legt hin'), note: e.kept ? 'Der andere Kartenstapel liegt in der Mitte' : 'Der angesehene Kartenstapel liegt in der Mitte', color: NEUTRAL }
    case 'swapOne': return { ...base, title: say('Du tauschst eine Karte', 'tauscht eine Karte'), note: knocked, color: MOVE_COLOR.swapOne }
    case 'swapAll': return { ...base, title: say('Du tauschst alle drei', 'tauscht alle drei'), note: knocked, color: MOVE_COLOR.swapAll }
    case 'shove': return { ...base, title: say('Du schiebst', 'schiebt'), color: MOVE_COLOR.shove }
    case 'newMiddle': return { ...base, title: 'Alle haben geschoben', note: 'Drei neue Karten in der Mitte', color: MOVE_COLOR.shove }
    case 'knock': return { ...base, title: say('Du klopfst! ✊', 'klopft! ✊'), note: 'Alle anderen haben noch einen Zug', color: MOVE_COLOR.knock }
    case 'stay': return { ...base, title: say('Du behältst', 'behält'), note: knocked, color: MOVE_COLOR.stay }
    case 'handEnd': {
      const r = e.result
      if (r.reason === 'knock') return { ...base, title: 'Karten auf den Tisch!', note: 'Es wird aufgedeckt', color: MOVE_COLOR.knock }
      const several = r.by.length > 1
      const du = r.by[0] === view.me
      const what = r.reason === 'feuer' ? 'Feuer 🔥' : 'Schnauz ⭐'
      return {
        ...base, player: several ? null : r.by[0], color: r.reason === 'feuer' ? '#C23A00' : '#8A6200',
        title: several ? `${r.by.length} × ${what}` : du ? `Du hast ${what}` : `hat ${what}`, note: 'Karten in die Mitte geworfen',
      }
    }
  }
}

/** Big announcement above the table: who did what. Stays until the next move. */
export default function ActionBanner({ view, players, nameOf, height }: { view: RoundView; players: Map<string, Player>; nameOf: (id: string) => string; height: number }) {
  const h = headline(view, nameOf)
  if (!h) return null
  const player = h.player ? players.get(h.player) : null
  return (
    <div role="status" aria-live="polite" className="absolute inset-x-2 top-2 z-[42] pointer-events-none">
      <div
        key={`${view.id}:${view.handNo}:${h.seq}`}
        className="go-announce flex items-center gap-2.5 rounded-2xl border-2 border-white/80 px-2.5 text-white shadow-[0_6px_18px_rgba(0,0,0,0.45)]"
        style={{ background: h.color, height }}
      >
        {player && <PlayerAvatar name={player.name} avatarUrl={player.avatar_url} size={height - 18} />}
        <span className="min-w-0 flex-1">
          {h.player && h.player !== view.me && <span className="block truncate text-[13px] font-semibold leading-tight text-white/90">{nameOf(h.player)}</span>}
          <span className="block truncate text-xl font-extrabold leading-tight">{h.title}</span>
          {h.note && height > 50 && <span className="block truncate text-[11px] font-medium leading-tight text-white/90">{h.note}</span>}
        </span>
      </div>
    </div>
  )
}
