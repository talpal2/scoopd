import { ChevronRight } from 'lucide-react'
import { RatingScoop } from './FlavorDisplay'

/**
 * The Shops tab of a chain: every shop with scoops, and store-bought pints on their own
 * line. Tapping one shows that shop.
 */
export default function ChainShops({ places, formatAverage, onPick }) {
  return (
    <div className="divide-y divide-line">
      {places.map(({ maker, title, detail, count, average }) => (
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
              {[detail, `${count} ${count === 1 ? 'scoop' : 'scoops'}`].filter(Boolean).join(' · ')}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-bold tabular-nums text-ink">
            <RatingScoop rating={average} />
            {formatAverage(average)}
            <ChevronRight className="-mr-1 w-4 h-4 text-muted" />
          </span>
        </button>
      ))}
    </div>
  )
}
