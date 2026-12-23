'use client'

import { scoreLabel } from '@/lib/go/cards'
import { resultText, resultTitle } from '@/lib/go/text'
import type { RoundView } from '@/lib/go/view'
import { Lives } from './GoTable'
import { isThrown, takenCards } from './moves'
import PlayingCard, { CARD_RADIUS, CARD_RATIO } from './PlayingCard'

type Props = {
  view: RoundView
  nameOf: (id: string) => string
  onNext: () => void
  waitingFor: string | null
  paused: boolean
  pauseButton?: React.ReactNode
}

/** End of a hand: everybody's cards, points and who loses a life. */
export default function GoResultSheet({ view, nameOf, onNext, waitingFor, paused, pauseButton }: Props) {
  const r = view.result!
  const ids = Object.keys(r.hands).sort((a, b) => r.scores[b].points - r.scores[a].points)
  // Up to four hands below each other with the details on the left, more in two columns with the details on top.
  const columns = ids.length > 4
  const rows = columns ? Math.ceil(ids.length / 2) : ids.length
  // As large as the height allows; about 150 px go to the title and the button.
  const share = `((82dvh - 150px) / ${rows} - ${columns ? 42 : 20}px)`
  const cardW = `max(30px, min(${columns ? '13vw, 68px' : '16.5vw, 74px'}, calc(${share} / ${CARD_RATIO})))`

  return (
    <div className="go-sheet absolute inset-x-0 bottom-0 z-[45] rounded-t-3xl border-t border-[#E4D9BF] bg-[#FBF6EA] px-3 pt-3 pb-3 shadow-[0_-10px_30px_rgba(0,0,0,0.35)]">
      {pauseButton && <div className="absolute right-3 top-3">{pauseButton}</div>}
      <p className="px-9 text-center font-[family-name:var(--font-display)] text-xl font-bold leading-tight text-[#23201A]">{resultTitle(r, view.me, nameOf)}</p>
      <p className="mt-0.5 text-center text-sm text-[#5F5746]">{resultText(r, view.me, nameOf)}</p>
      <ul className={`mt-2.5 ${columns ? 'grid grid-cols-2 gap-1.5' : 'space-y-1.5'}`}>
        {ids.map(id => {
          const p = view.players.find(x => x.id === id)!
          const lost = r.losers.includes(id)
          const taken = isThrown(r) && r.by.includes(id) ? takenCards(view, id) : []
          const name = <span className={`min-w-0 truncate leading-tight text-[#23201A] ${columns ? 'flex-1 text-sm' : 'text-base'} ${id === view.me ? 'font-extrabold' : 'font-semibold'}`}>{nameOf(id)}</span>
          const score = <span className={`whitespace-nowrap font-extrabold leading-none tabular-nums text-[#23201A] ${columns ? 'text-sm' : 'text-xl'}`}>{scoreLabel(r.scores[id])}</span>
          const lives = (
            <span className="flex shrink-0 items-center gap-1">
              {lost && !p.out && <span className="text-xs font-bold leading-none text-[#C8443B]">−1</span>}
              <Lives p={p} size={columns ? 10 : 13} />
            </span>
          )
          return (
            <li key={id} className={`rounded-2xl border px-2.5 ${columns ? 'py-1.5' : 'flex items-center gap-3 py-1.5'} ${lost ? 'border-[#C8443B]/35 bg-[#C8443B]/10' : 'border-[#E4D9BF] bg-[#FFFDF7]'}`}>
              {columns
                ? <div className="mb-1 flex items-center gap-1.5">{name}{score}{lives}</div>
                : <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">{name}{score}{lives}</div>}
              <div className={`flex shrink-0 gap-1.5 ${columns ? 'justify-center' : ''}`}>
                {r.hands[id].map(c => (
                  <span
                    key={c}
                    title={taken.includes(c) ? 'aus der Mitte' : undefined}
                    style={{ width: cardW, height: `calc(${cardW} * ${CARD_RATIO})`, borderRadius: CARD_RADIUS, boxShadow: taken.includes(c) ? '0 0 0 3px #F0B400, 0 0 10px 2px rgba(240,180,0,0.7)' : '0 1px 4px rgba(0,0,0,0.35)' }}
                  >
                    <PlayingCard card={c} />
                  </span>
                ))}
              </div>
            </li>
          )
        })}
      </ul>
      <button onClick={onNext} disabled={waitingFor !== null || paused} className="mt-2.5 w-full min-h-12 rounded-xl bg-[#2E6B3A] px-3 font-semibold text-white disabled:bg-[#EFE5CC] disabled:text-[#5F5746]">
        {waitingFor !== null ? (waitingFor ? `Warten auf ${waitingFor} …` : 'Gleich geht es weiter …') : view.phase === 'finished' ? '🏆 Zum Ergebnis' : r.replay ? 'Blatt wiederholen' : 'Nächstes Blatt'}
      </button>
    </div>
  )
}
