import { useState } from 'react'
import { getRatingColor } from '../constants/ratingColors'
import { formatRating } from '../lib/flavorBreakdown'
import { describeExtras } from '../lib/extras'

const FLAVORS_SHOWN = 3

/** A little scoop in the same color as that rating's scoop in the Scoop'd Stack. */
export function RatingScoop({ rating, className = 'w-4 h-4' }) {
  const { fill, edge } = getRatingColor(rating)
  return (
    <svg viewBox="0 0 20 20" className={`shrink-0 ${className}`} aria-hidden="true">
      <path
        d="M2 12C2 5 6 2 10 2s8 3 8 10c0 1.5-1 3-2.5 3-1 0-1.5-.7-2-.7s-1 2.7-2.5 2.7-1.5-1.7-2.3-1.7S7 16.5 5.5 16.5 2 14.5 2 12Z"
        fill={fill}
        stroke={edge}
        strokeWidth="1.5"
      />
    </svg>
  )
}

/** The overall score. Says "avg" when the flavors were rated separately. */
export function RatingPill({ rating, isAverage = false, className = 'bg-blush' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[15px] font-bold tabular-nums text-ink ${className}`}
    >
      <RatingScoop rating={rating} className="w-4.5 h-4.5" />
      {formatRating(rating)}
      {isAverage && <span className="text-[13px] font-normal text-muted">avg</span>}
    </span>
  )
}

/** What came with a scoop, for right under its `FlavorList`. Nothing without extras. */
export function ExtrasLine({ extras, className = 'text-[15px]' }) {
  const words = describeExtras(extras)
  if (!words) return null
  return <p className={`leading-snug text-ink break-words ${className}`}>{words}</p>
}

/**
 * The flavors of one check-in, from `getFlavorSummary`. Flavors rated separately get a line
 * each; a combo reads as one name. Long lists stop at three until opened, unless `showAll`.
 * `showStyles` puts each flavor's own style under its name.
 */
export function FlavorList({ flavors, ratedSeparately, showAll = false, showStyles = false }) {
  const [opened, setOpened] = useState(false)

  if (!ratedSeparately) {
    return (
      <p className="text-[19px] font-bold leading-tight text-ink break-words">
        {flavors.map((flavor, idx) => (
          <span key={`${flavor.name}-${idx}`}>
            {idx > 0 && <span className="font-normal text-muted"> + </span>}
            {flavor.name}
          </span>
        ))}
      </p>
    )
  }

  const hiddenCount = flavors.length - FLAVORS_SHOWN
  const canOpen = !showAll && hiddenCount > 0
  const visible = canOpen && !opened ? flavors.slice(0, FLAVORS_SHOWN) : flavors

  return (
    <div>
      <ul className="divide-y divide-line">
        {visible.map((flavor, idx) => (
          <li
            key={`${flavor.name}-${idx}`}
            className="flex items-start gap-3 py-2 text-base leading-snug text-ink first:pt-0 last:pb-0"
          >
            <span className="min-w-0 flex-1 font-semibold break-words">
              {flavor.name}
              {showStyles && flavor.baseStyle && (
                <span className="block text-[13px] font-normal text-muted">{flavor.baseStyle}</span>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-1.5 font-bold tabular-nums">
              <RatingScoop rating={flavor.rating} />
              {formatRating(flavor.rating)}
            </span>
          </li>
        ))}
      </ul>
      {canOpen && (
        <button
          type="button"
          aria-expanded={opened}
          onClick={(e) => {
            e.stopPropagation()
            setOpened((prev) => !prev)
          }}
          className="-mb-1.5 py-2 text-sm font-semibold text-berry hover:underline"
        >
          {opened
            ? 'Show fewer'
            : `+${hiddenCount} more ${hiddenCount === 1 ? 'flavor' : 'flavors'}`}
        </button>
      )}
    </div>
  )
}
