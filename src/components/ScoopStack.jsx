import { useId } from 'react'

// One fill / outline pair per rating, from 0.0 (pale) up to 5.0 (raspberry)
const SCOOP_FLAVORS = [
  { fill: '#EFEBE6', edge: '#D6CEC5' },
  { fill: '#F6EDDA', edge: '#DFCFAE' },
  { fill: '#FCEBBE', edge: '#E9CE86' },
  { fill: '#FADD9C', edge: '#E3B95C' },
  { fill: '#FBD0A0', edge: '#E8A968' },
  { fill: '#FBC1A0', edge: '#E8956C' },
  { fill: '#FBB9AF', edge: '#E88D82' },
  { fill: '#FBADB4', edge: '#E67E8A' },
  { fill: '#FA9DB6', edge: '#E26C8D' },
  { fill: '#F78AB0', edge: '#DA5688' },
  { fill: '#F26CA2', edge: '#C93F7D' },
]

const INK = '#4A1530'
const SELECTED_EDGE = '#9D174D'

// Drawing units; the picture is 300 wide and scales to its container
const WIDTH = 300
const CENTER = WIDTH / 2
const HALF_SCOOP = 70
const HALF_CONE = 57
const CONE_HEIGHT = 100
const CHERRY_ROOM = 26
const OVERLAP = 30 // how much of each scoop is tucked under the one above

// Every scoop gets MIN_SCOOP of height so its numbers fit. The growth on top of
// that is proportional to its count, and scaled so that neither the whole tower
// nor a single scoop can pass its limit, however many ice creams are logged.
const MIN_SCOOP = 27
const MAX_TOTAL_GROWTH = 160
const MAX_SCOOP_GROWTH = 75
const MAX_GROWTH_PER_ICE_CREAM = 14

// The uneven melted edge along the bottom of a scoop: [half width, drip depth]
const DRIPS = [
  [0.2, 8],
  [0.13, 5],
  [0.24, 10],
  [0.15, 6],
  [0.18, 9],
  [0.1, 5],
]

function scoopPath(top, bottom) {
  const left = CENTER - HALF_SCOOP
  const right = CENTER + HALF_SCOOP
  const height = bottom - top
  const shoulder = Math.min(22, height * 0.32)
  const lipWidth = HALF_SCOOP + 1
  const drips = DRIPS.map(
    ([half, depth]) => `q${-half * lipWidth} ${depth} ${-2 * half * lipWidth} 0`
  ).join('')

  return [
    `M${left + 3} ${bottom - 9}`,
    `C${left - 5} ${bottom - height * 0.4} ${left - 1} ${top + shoulder * 1.5} ${left + 12} ${top + shoulder * 0.75}`,
    `C${left + 24} ${top + shoulder * 0.2} ${CENTER - 26} ${top} ${CENTER} ${top}`,
    `S${right - 24} ${top + shoulder * 0.2} ${right - 12} ${top + shoulder * 0.75}`,
    `C${right + 1} ${top + shoulder * 1.5} ${right + 5} ${bottom - height * 0.4} ${right - 3} ${bottom - 9}`,
    `q6 4 4 9${drips}q-2 -5 4 -9Z`,
  ].join('')
}

function formatScoops(count) {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'scoop' : 'scoops'}`
}

function layOutScoops(ratings, counts) {
  const filled = ratings
    .map((rating, index) => ({ rating, index, count: counts[rating] || 0 }))
    .filter((scoop) => scoop.count > 0)
  if (filled.length === 0) return { scoops: [], coneTop: 8 }

  const total = filled.reduce((sum, scoop) => sum + scoop.count, 0)
  const largest = Math.max(...filled.map((scoop) => scoop.count))
  const growth = Math.min(
    MAX_GROWTH_PER_ICE_CREAM,
    MAX_TOTAL_GROWTH / total,
    MAX_SCOOP_GROWTH / largest
  )
  const visibleHeights = filled.map((scoop) => MIN_SCOOP + growth * scoop.count)
  const coneTop = CHERRY_ROOM + OVERLAP + visibleHeights.reduce((sum, h) => sum + h, 0)

  // Lowest rating sits on the cone; each better rating is stacked on top of it
  let bottom = coneTop
  const scoops = filled.map((scoop, i) => {
    const visible = visibleHeights[i]
    const isTop = i === filled.length - 1
    const placed = {
      ...scoop,
      isTop,
      top: bottom - visible - OVERLAP,
      bottom,
      labelY: isTop ? bottom - (visible + OVERLAP) / 2 + 12 : bottom - visible / 2 + 8,
    }
    bottom -= visible
    return placed
  })
  return { scoops, coneTop }
}

/**
 * The Scoop'd Stack drawing: a waffle cone with one scoop per rating.
 * `ratings` runs low to high ('0.0' … '5.0'); `counts` maps each to its total.
 */
export default function ScoopStack({ ratings, counts, selected, onSelect }) {
  const waffleId = `waffle-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const { scoops, coneTop } = layOutScoops(ratings, counts)
  const isEmpty = scoops.length === 0
  const emptyRatings = ratings.filter((rating) => !counts[rating])
  const viewHeight = coneTop + CONE_HEIGHT + 8

  return (
    <div className="flex flex-col items-center gap-3">
      <svg
        viewBox={`0 0 ${WIDTH} ${viewHeight}`}
        className={`w-full max-w-xs ${isEmpty ? 'opacity-50' : ''}`}
        role="group"
        aria-label="Scoops by rating"
      >
        <defs>
          <pattern
            id={waffleId}
            width="14"
            height="14"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(38) skewX(-14)"
          >
            <rect width="14" height="14" fill="#EDB36A" />
            <path d="M0 0H14M0 0V14" stroke="#C9822F" strokeWidth="2.4" />
            <path d="M2 2H14M2 2V14" stroke="#F8D29B" strokeWidth="1.2" />
          </pattern>
        </defs>

        <path
          d={`M${CENTER - HALF_CONE} ${coneTop - 6}L${CENTER - 5} ${coneTop + CONE_HEIGHT - 4}Q${CENTER} ${coneTop + CONE_HEIGHT + 3} ${CENTER + 5} ${coneTop + CONE_HEIGHT - 4}L${CENTER + HALF_CONE} ${coneTop - 6}Z`}
          fill={`url(#${waffleId})`}
          stroke="#C07A2B"
          strokeWidth="2"
          strokeLinejoin="round"
          aria-hidden="true"
        />

        {scoops.map(({ rating, index, count, isTop, top, bottom, labelY }) => {
          const { fill, edge } = SCOOP_FLAVORS[index] || SCOOP_FLAVORS[5]
          const isSelected = selected === rating

          return (
            <g
              key={rating}
              role="button"
              tabIndex={0}
              aria-pressed={isSelected}
              aria-label={`Rated ${rating}: ${formatScoops(count)}`}
              onClick={() => onSelect(rating)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                onSelect(rating)
              }}
              className="group cursor-pointer outline-none hover:brightness-95"
            >
              <path
                d={scoopPath(top, bottom)}
                fill={fill}
                stroke={isSelected ? SELECTED_EDGE : edge}
                strokeWidth={isSelected ? 3 : 1.4}
                strokeLinejoin="round"
                className="group-focus-visible:stroke-pink-800 group-focus-visible:stroke-3"
              />
              {isTop && (
                <path
                  d={`M${CENTER - 50} ${top + 22}Q${CENTER - 41} ${top + 11} ${CENTER - 24} ${top + 8}`}
                  stroke="#fff"
                  strokeWidth="5"
                  strokeLinecap="round"
                  fill="none"
                  opacity="0.7"
                />
              )}
              {isSelected && (
                <path
                  d={`M${CENTER - HALF_SCOOP - 22} ${labelY - 11}l11 6l-11 6Z`}
                  fill={SELECTED_EDGE}
                  aria-hidden="true"
                />
              )}
              <text
                x={CENTER - HALF_SCOOP + 13}
                y={labelY}
                fontSize="14"
                fontWeight="800"
                fill={INK}
              >
                {rating}
              </text>
              <text
                x={CENTER + HALF_SCOOP - 11}
                y={labelY}
                textAnchor="end"
                fontSize="12"
                fontWeight="700"
                fill={INK}
              >
                {formatScoops(count)}
              </text>
            </g>
          )
        })}

        {!isEmpty && (
          <g aria-hidden="true" pointerEvents="none">
            <path
              d={`M${CENTER} 16Q${CENTER + 4} 4 ${CENTER + 14} 3`}
              stroke="#7A3B2A"
              strokeWidth="2"
              fill="none"
            />
            <circle cx={CENTER} cy="20" r="8.5" fill="#D7263D" />
            <circle cx={CENTER - 3} cy="17" r="2.2" fill="#fff" opacity="0.8" />
          </g>
        )}
      </svg>

      {!isEmpty && emptyRatings.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-gray-500">
          <span>None yet:</span>
          {emptyRatings.map((rating) => (
            <button
              key={rating}
              type="button"
              aria-pressed={selected === rating}
              onClick={() => onSelect(rating)}
              className={`px-2.5 py-1 rounded-full border border-dashed font-bold tabular-nums cursor-pointer ${
                selected === rating
                  ? 'border-pink-600 bg-pink-50 text-pink-700'
                  : 'border-gray-300 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {rating}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
