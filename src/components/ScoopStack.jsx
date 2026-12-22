import { useId } from 'react'

// One color per rating, from 0.0 (milk) through vanilla, caramel and peach up to
// 5.0 (raspberry). `light` and `shade` are the lit and shadowed sides of the scoop.
const SCOOP_FLAVORS = [
  { light: '#F4F1EB', base: '#EEE8DF', shade: '#DABBB8' },
  { light: '#F8F2E4', base: '#F4EAD3', shade: '#DEBCAF' },
  { light: '#F8ECD1', base: '#F3E0B5', shade: '#DDB599' },
  { light: '#F5E3C0', base: '#EFD29A', shade: '#DAAA85' },
  { light: '#F6DCC1', base: '#F0C79B', shade: '#DBA286' },
  { light: '#F5D2BF', base: '#EFB797', shade: '#DA9683' },
  { light: '#F4CDC6', base: '#EDAFA3', shade: '#D9918C' },
  { light: '#F6C9CC', base: '#F0A8AC', shade: '#DB8B93' },
  { light: '#F4C1CC', base: '#EE9BAC', shade: '#DA8293' },
  { light: '#F2B8C7', base: '#EA8CA5', shade: '#D7778D' },
  { light: '#EDADBF', base: '#E27A98', shade: '#D16984' },
]

const INK = '#3F1624'
const SELECTED_EDGE = '#9D174D'

// Drawing units; the picture is 300 wide and scales to its container
const WIDTH = 300
const CENTER = WIDTH / 2
const HALF_SCOOP = 70
const HALF_CONE = 57
const CONE_HEIGHT = 100
const TOP_MARGIN = 6
const OVERLAP = 30 // how much of each scoop is tucked under the one above

// Every scoop gets MIN_SCOOP of height so its numbers fit. The growth on top of
// that is proportional to its count, and scaled so that neither the whole tower
// nor a single scoop can pass its limit, however many ice creams are logged.
const MIN_SCOOP = 27
const MAX_TOTAL_GROWTH = 160
const MAX_SCOOP_GROWTH = 75
const MAX_GROWTH_PER_ICE_CREAM = 14

// Repeatable "random" number from 0 to 1, so each scoop keeps its own edge
function jitter(a, b) {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return v - Math.floor(v)
}

// The slightly ragged bottom edge of a scoop, drawn right to left
function raggedEdge(index) {
  const steps = 7
  const span = 2 * HALF_SCOOP + 4
  const weights = Array.from({ length: steps }, (_, k) => 0.6 + jitter(index, k))
  const total = weights.reduce((sum, w) => sum + w, 0)
  return weights
    .map((weight, k) => {
      const width = (weight / total) * span
      const depth = (1.5 + jitter(index + 20, k) * 4) * 1.6
      const rise = k === steps - 1 ? 0 : k % 2 ? -0.8 : 0.8
      return `q${-width / 2} ${depth} ${-width} ${rise}`
    })
    .join('')
}

function scoopPath(index, top, bottom) {
  const left = CENTER - HALF_SCOOP
  const right = CENTER + HALF_SCOOP
  const height = bottom - top
  const shoulder = Math.min(24, height * 0.34)

  return [
    `M${left + 2} ${bottom - 6}`,
    `C${left - 3} ${bottom - height * 0.42} ${left - 1} ${top + shoulder * 1.5} ${left + 12} ${top + shoulder * 0.75}`,
    `C${left + 25} ${top + shoulder * 0.18} ${CENTER - 28} ${top} ${CENTER} ${top}`,
    `S${right - 25} ${top + shoulder * 0.18} ${right - 12} ${top + shoulder * 0.75}`,
    `C${right + 1} ${top + shoulder * 1.5} ${right + 3} ${bottom - height * 0.42} ${right - 2} ${bottom - 6}`,
    `q5 2 4 6${raggedEdge(index)}q-1 -4 4 -6Z`,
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
  const coneTop = TOP_MARGIN + OVERLAP + visibleHeights.reduce((sum, h) => sum + h, 0)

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
  const uid = `stack-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const { scoops, coneTop } = layOutScoops(ratings, counts)
  const isEmpty = scoops.length === 0
  const emptyRatings = ratings.filter((rating) => !counts[rating])
  const viewHeight = coneTop + CONE_HEIGHT + 8
  const conePath = `M${CENTER - HALF_CONE} ${coneTop - 6}L${CENTER - 5} ${coneTop + CONE_HEIGHT - 4}Q${CENTER} ${coneTop + CONE_HEIGHT + 3} ${CENTER + 5} ${coneTop + CONE_HEIGHT - 4}L${CENTER + HALF_CONE} ${coneTop - 6}Z`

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
            id={`${uid}-waffle`}
            width="13"
            height="13"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(38) skewX(-14)"
          >
            <rect width="13" height="13" fill="#DDA868" />
            <path d="M0 0H13M0 0V13" stroke="#BD8242" strokeWidth="2" />
            <path d="M1.6 1.6H13M1.6 1.6V13" stroke="#EBC38D" strokeWidth="0.9" />
          </pattern>
          <linearGradient id={`${uid}-cone-side`}>
            <stop offset="0" stopColor="#5B2B10" stopOpacity="0.22" />
            <stop offset="0.35" stopColor="#FFFFFF" stopOpacity="0.12" />
            <stop offset="1" stopColor="#5B2B10" stopOpacity="0.38" />
          </linearGradient>
          <linearGradient id={`${uid}-cone-top`} x2="0" y2="1">
            <stop offset="0" stopColor="#4A200A" stopOpacity="0.55" />
            <stop offset="0.22" stopColor="#4A200A" stopOpacity="0" />
          </linearGradient>
          {/* Soft shadow a scoop casts on the one below it */}
          <linearGradient id={`${uid}-shadow`} x2="0" y2="1">
            <stop offset="0" stopColor="#6B2230" stopOpacity="0.4" />
            <stop offset="0.5" stopColor="#6B2230" stopOpacity="0.14" />
            <stop offset="1" stopColor="#6B2230" stopOpacity="0" />
          </linearGradient>
          {scoops.map(({ rating, index, isTop, top, bottom }) => {
            const { light, base, shade } = SCOOP_FLAVORS[index] || SCOOP_FLAVORS[5]
            return (
              <radialGradient
                key={rating}
                id={`${uid}-scoop-${index}`}
                gradientUnits="userSpaceOnUse"
                cx={CENTER - 26}
                cy={isTop ? top + 16 : bottom - 26 - (bottom - top - OVERLAP) * 0.35}
                r="112"
              >
                <stop offset="0" stopColor={light} />
                <stop offset="0.45" stopColor={base} />
                <stop offset="1" stopColor={shade} />
              </radialGradient>
            )
          })}
        </defs>

        <g aria-hidden="true">
          <path d={conePath} fill={`url(#${uid}-waffle)`} />
          <path d={conePath} fill={`url(#${uid}-cone-side)`} />
          {!isEmpty && <path d={conePath} fill={`url(#${uid}-cone-top)`} />}
        </g>

        {scoops.map(({ rating, index, count, isTop, top, bottom, labelY }) => {
          const outline = scoopPath(index, top, bottom)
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
                d={outline}
                fill={`url(#${uid}-scoop-${index})`}
                stroke={isSelected ? SELECTED_EDGE : 'none'}
                strokeWidth="3"
                strokeLinejoin="round"
                className="group-focus-visible:stroke-pink-800"
              />
              {!isTop && (
                <path
                  d={`M${CENTER - HALF_SCOOP + 2} ${top + OVERLAP - 8}h${2 * HALF_SCOOP - 4}v20h${4 - 2 * HALF_SCOOP}Z`}
                  fill={`url(#${uid}-shadow)`}
                  pointerEvents="none"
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
                fontWeight="600"
                fill={INK}
              >
                {formatScoops(count)}
              </text>
            </g>
          )
        })}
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
