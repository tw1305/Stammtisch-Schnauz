'use client'

import { scoreLabel } from '@/lib/go/cards'
import { resultText, resultTitle } from '@/lib/go/text'
import type { RoundView } from '@/lib/go/view'
import { Lives } from './GoTable'
import { isThrown, takenCards } from './moves'
import PlayingCard from './PlayingCard'

/** End of a hand: everybody's cards, points and who loses a life. */
export default function GoResultSheet({ view, nameOf, onNext, waitingFor, paused, pauseButton }: { view: RoundView; nameOf: (id: string) => string; onNext: () => void; waitingFor: string | null; paused: boolean; pauseButton?: React.ReactNode }) {
  const r = view.result!
  const ids = Object.keys(r.hands).sort((a, b) => r.scores[b].points - r.scores[a].points)
  const tight = ids.length > 5
  return (
    <div className="go-sheet absolute inset-x-0 bottom-0 z-[45] rounded-t-3xl border-t border-[#E4D9BF] bg-[#FBF6EA] px-4 pt-3 pb-3 shadow-[0_-10px_30px_rgba(0,0,0,0.35)]">
      {pauseButton && <div className="absolute right-3 top-3">{pauseButton}</div>}
      <p className="text-center font-[family-name:var(--font-display)] text-xl font-bold text-[#23201A]">{resultTitle(r, view.me, nameOf)}</p>
      <p className="mt-0.5 text-center text-sm text-[#7C7461]">{resultText(r, view.me, nameOf)}</p>
      <ul className={`mt-2 ${tight ? 'space-y-0.5' : 'space-y-1'}`}>
        {ids.map(id => {
          const p = view.players.find(x => x.id === id)!
          const lost = r.losers.includes(id)
          const taken = isThrown(r) && r.by.includes(id) ? takenCards(view, id) : []
          return (
            <li key={id} className={`flex items-center gap-2 rounded-xl px-2 ${tight ? 'py-0.5' : 'py-1'} ${lost ? 'bg-[#C8443B]/10' : ''}`}>
              <span className={`flex-1 min-w-0 truncate text-sm ${id === view.me ? 'font-bold' : 'font-medium'} text-[#23201A]`}>{nameOf(id)}</span>
              <span className="flex gap-1">
                {r.hands[id].map(c => <span key={c} className="rounded-[5px]" title={taken.includes(c) ? 'aus der Mitte' : undefined} style={{ width: tight ? 25 : 34, aspectRatio: '2 / 3', boxShadow: taken.includes(c) ? '0 0 0 2.5px #F0B400' : undefined }}><PlayingCard card={c} mini /></span>)}
              </span>
              <span className="w-[62px] text-right text-sm font-extrabold tabular-nums text-[#23201A]">{scoreLabel(r.scores[id])}</span>
              <span className="w-[76px] flex items-center justify-end gap-1">
                {lost && !p.out && <span className="text-xs font-bold text-[#C8443B]">−1</span>}
                <Lives p={p} />
              </span>
            </li>
          )
        })}
      </ul>
      <button onClick={onNext} disabled={waitingFor !== null || paused} className="mt-3 w-full min-h-12 rounded-xl bg-[#2E6B3A] px-3 font-semibold text-white disabled:bg-[#EFE5CC] disabled:text-[#5F5746]">
        {waitingFor !== null ? (waitingFor ? `Warten auf ${waitingFor} …` : 'Gleich geht es weiter …') : view.phase === 'finished' ? '🏆 Zum Ergebnis' : r.replay ? 'Blatt wiederholen' : 'Nächstes Blatt'}
      </button>
    </div>
  )
}
