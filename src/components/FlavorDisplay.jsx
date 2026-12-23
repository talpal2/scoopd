import { useState } from 'react'
import { getRatingColor } from '../constants/ratingColors'
import { formatRating } from '../lib/flavorBreakdown'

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

/**
 * The flavors of one check-in, from `getFlavorSummary`. Flavors rated separately get a line
 * each; a combo reads as one name. Long lists stop at three until opened, unless `showAll`.
 */
export function FlavorList({ flavors, ratedSeparately, showAll = false }) {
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
            <span className="min-w-0 flex-1 font-semibold break-words">{flavor.name}</span>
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

/** Stands in for a photo: a cone with one scoop per flavor, up to three, best on top. */
export function FlavorCone({ flavors, className = '' }) {
  const scoops = flavors.slice(0, FLAVORS_SHOWN)
  const height = 62 + scoops.length * 24
  const rim = height - 48

  return (
    <svg viewBox={`0 0 70 ${height}`} className={`shrink-0 ${className}`} aria-hidden="true">
      <path
        d={`M16 ${rim - 2}L33 ${height - 4}Q35 ${height} 37 ${height - 4}L54 ${rim - 2}Z`}
        fill="#EDB36A"
        stroke="#C9822F"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d={`M23 ${rim}L41 ${rim + 32}M35 ${rim}L46 ${rim + 20}M47 ${rim}L29 ${rim + 32}M35 ${rim}L24 ${rim + 20}`}
        stroke="#C9822F"
        strokeWidth="1.2"
      />
      {scoops
        .map((flavor, idx) => ({ ...getRatingColor(flavor.rating), fromCone: scoops.length - 1 - idx }))
        .reverse()
        .map(({ fill, edge, fromCone }) => {
          const y = rim - fromCone * 24
          return (
            <path
              key={fromCone}
              d={`M10 ${y}C8 ${y - 22} 20 ${y - 34} 35 ${y - 34}S62 ${y - 22} 60 ${y}c0 4-5 5-8 2-2 5-8 6-10 1-2 6-10 6-12 0-3 5-9 4-10-1-4 3-10 2-10-2Z`}
              fill={fill}
              stroke={edge}
              strokeWidth="1.8"
            />
          )
        })}
    </svg>
  )
}
