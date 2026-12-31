import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { formatDistance } from '../lib/distanceUnits'
import { RatingScoop } from './FlavorDisplay'

// How many places are listed before "Show all"
const PLACES_SHOWN = 10

/**
 * The Shops tab of a chain: store-bought pints on their own line, then every shop with
 * scoops, in the order given. Tapping one shows that shop.
 */
export default function ChainShops({ places, formatAverage, onPick }) {
  const [showsAll, setShowsAll] = useState(false)
  const shown = showsAll ? places : places.slice(0, PLACES_SHOWN)
  return (
    <div className="divide-y divide-line">
      {shown.map(({ maker, title, detail, count, average, meters, showsDistance }) => (
        <button
          key={maker.id}
          type="button"
          onClick={() => onPick(maker)}
          className="flex w-full items-center justify-between gap-3 py-2.5 text-left"
        >
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold leading-snug text-ink break-words">
              {title}
            </span>
            <span className="block text-[13px] text-muted break-words">
              {[
                detail,
                showsDistance && formatDistance(meters),
                `${count} ${count === 1 ? 'scoop' : 'scoops'}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-bold tabular-nums text-ink">
            <RatingScoop rating={average} />
            {formatAverage(average)}
            <ChevronRight className="-mr-1 w-4 h-4 text-muted" />
          </span>
        </button>
      ))}
      {places.length > PLACES_SHOWN && (
        <button type="button" onClick={() => setShowsAll((prev) => !prev)} className="btn-text py-2">
          {showsAll ? 'Show fewer' : `Show all ${places.length} places`}
        </button>
      )}
    </div>
  )
}
