import { cardName } from '@/lib/go/cards'
import { toMove, type GoEvent } from '@/lib/go/engine'
import type { RoundView } from '@/lib/go/view'
import { MOVE_COLOR, isThrown, takenCards } from './moves'

export type Headline = { seq: number; text: string; sub: string | null; color: string }

const NEUTRAL = '#5A4A30'

/**
 * What has just happened, as you would say it at the table. Never names swapped cards: watching
 * the table is part of the game. Only Feuer and Schnauz are explained, their cards lie open.
 */
export function headline(view: RoundView, nameOf: (id: string) => string): Headline | null {
  const e = view.log.findLast((x): x is Exclude<GoEvent, { type: 'roundEnd' }> => x.type !== 'roundEnd')
  if (!e) return null
  const who = 'player' in e ? e.player : e.type === 'deal' ? e.dealer : null
  const say = (du: string, other: string) => (who === view.me ? `Du ${du}` : `${who ? nameOf(who) : ''} ${other}`)
  const mover = toMove(view)
  const next = mover && mover !== view.me && mover !== who ? `${nameOf(mover)} ist dran` : null
  const knocked = view.knockedBy && view.knockedBy !== who ? `✊ ${view.knockedBy === view.me ? 'Du hast' : `${nameOf(view.knockedBy)} hat`} geklopft` : null
  const sub = [knocked, next].filter(Boolean).join(' · ') || null
  const line = (text: string, color: string, extra: string | null = sub): Headline => ({ seq: e.seq, text, sub: extra, color })
  switch (e.type) {
    case 'deal': return line(say('gibst', 'gibt'), NEUTRAL, `Blatt ${e.handNo}`)
    case 'look': return line(say('schaust in einen Kartenstapel', 'schaut in einen Kartenstapel'), NEUTRAL)
    case 'decide': return line(e.kept ? say('behältst deinen Kartenstapel', 'behält den Kartenstapel') : say('legst den Kartenstapel hin', 'legt den Kartenstapel hin'), NEUTRAL)
    case 'swapOne': return line(say('tauschst eine Karte', 'tauscht eine Karte'), MOVE_COLOR.swapOne)
    case 'swapAll': return line(say('tauschst alle drei', 'tauscht alle drei'), MOVE_COLOR.swapAll)
    case 'shove': return line(say('schiebst', 'schiebt'), MOVE_COLOR.shove)
    case 'newMiddle': return line('Alle haben geschoben: neue Mitte', MOVE_COLOR.shove)
    case 'knock': return line(say('klopfst! ✊', 'klopft! ✊'), MOVE_COLOR.knock, ['Alle anderen haben noch einen Zug', next].filter(Boolean).join(' · '))
    case 'stay': return line(say('behältst deine Karten', 'behält die Karten'), MOVE_COLOR.stay)
    case 'handEnd': {
      const r = e.result
      if (!isThrown(r)) return line('Karten auf den Tisch!', MOVE_COLOR.knock, 'Es wird aufgedeckt')
      const what = r.reason === 'feuer' ? 'Feuer 🔥' : 'Schnauz ⭐'
      const color = r.reason === 'feuer' ? '#C23A00' : '#8A6200'
      if (r.by.length > 1) return line(`${r.by.length} × ${what}`, color, 'Schon beim Austeilen')
      const taken = takenCards(view, r.by[0])
      return line(
        `${r.by[0] === view.me ? 'Du hast' : `${nameOf(r.by[0])} hat`} ${what}`, color,
        taken.length === 1 ? `${cardName(taken[0])} kam aus der Mitte` : taken.length === 3 ? 'Alle drei Karten kamen aus der Mitte' : 'Schon beim Austeilen'
      )
    }
  }
}
