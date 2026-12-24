import { getRatingColor } from '../constants/ratingColors'

const SCOOPS_SHOWN = 3
const FLIGHT_CUPS_SHOWN = 6
const SCOOP_STEP = 24 // how far each scoop sits above the one under it

const WAFFLE = { fill: '#EDB36A', edge: '#C9822F' }
const SUGAR = { fill: '#D08F4E', edge: '#9A5B22' }
const CAKE = { fill: '#F7DDAE', edge: '#D3A45F' }
const PAPER = { fill: '#FFFFFF', edge: '#D9A9BC', stripe: '#F9C6D8' }
const GLASS = { fill: '#E3F1F6', edge: '#8FB4C2' }
const WOOD = { fill: '#D9A066', edge: '#A66E35' }
const COOKIE = { fill: '#7A4A34', edge: '#553020', holes: '#553020' }

function Picture({ height, className, children }) {
  return (
    <svg viewBox={`0 0 70 ${height}`} className={`shrink-0 ${className}`} aria-hidden="true">
      {children}
    </svg>
  )
}

/** One scoop, 50 wide and 34 tall, with its melted edge resting on `y`. */
function Scoop({ rating, y, x = 0, scale = 1 }) {
  const { fill, edge } = getRatingColor(rating)
  return (
    <path
      transform={`translate(${x} ${y}) scale(${scale})`}
      d="M10 0C8 -22 20 -34 35 -34S62 -22 60 0c0 4-5 5-8 2-2 5-8 6-10 1-2 6-10 6-12 0-3 5-9 4-10-1-4 3-10 2-10-2Z"
      fill={fill}
      stroke={edge}
      strokeWidth={1.8 / scale}
    />
  )
}

/** Scoops piled on a rim at `y`, best rated on top. */
function ScoopPile({ flavors, y }) {
  return flavors
    .map((flavor, idx) => (
      <Scoop
        key={idx}
        rating={flavor.rating}
        y={y - (flavors.length - 1 - idx) * SCOOP_STEP}
      />
    ))
    .reverse()
}

// Where the rim goes so that the whole pile fits above it
function pileHeight(flavors) {
  return 14 + flavors.length * SCOOP_STEP
}

function WaffleCone({ flavors, className }) {
  const rim = pileHeight(flavors)
  const tip = rim + 48
  return (
    <Picture height={tip} className={className}>
      <path
        d={`M16 ${rim - 2}L33 ${tip - 4}Q35 ${tip} 37 ${tip - 4}L54 ${rim - 2}Z`}
        fill={WAFFLE.fill}
        stroke={WAFFLE.edge}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d={`M23 ${rim}L41 ${rim + 32}M35 ${rim}L46 ${rim + 20}M47 ${rim}L29 ${rim + 32}M35 ${rim}L24 ${rim + 20}`}
        stroke={WAFFLE.edge}
        strokeWidth="1.2"
      />
      <ScoopPile flavors={flavors} y={rim} />
    </Picture>
  )
}

// Darker and slimmer than a waffle cone, with a smooth band around the top
function SugarCone({ flavors, className }) {
  const rim = pileHeight(flavors)
  const tip = rim + 52
  return (
    <Picture height={tip} className={className}>
      <path
        d={`M21 ${rim + 14}L34 ${tip - 2}Q35 ${tip} 36 ${tip - 2}L49 ${rim + 14}Z`}
        fill={SUGAR.fill}
        stroke={SUGAR.edge}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d={`M24.5 ${rim + 23}H45.5M28 ${rim + 32}H42M30 ${rim + 15}L32 ${rim + 42}M40 ${rim + 15}L38 ${rim + 42}`}
        stroke={SUGAR.edge}
        strokeWidth="1.1"
      />
      <path
        d={`M17 ${rim - 2}H53L50.5 ${rim + 15}H19.5Z`}
        fill={SUGAR.fill}
        stroke={SUGAR.edge}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <ScoopPile flavors={flavors} y={rim} />
    </Picture>
  )
}

// The flat-bottomed wafer kind
function CakeCone({ flavors, className }) {
  const rim = pileHeight(flavors)
  const base = rim + 42
  return (
    <Picture height={base + 1} className={className}>
      <path
        d={`M23 ${rim + 16}H47L44 ${base - 2}Q43.8 ${base} 42 ${base}H28Q26.2 ${base} 26 ${base - 2}Z`}
        fill={CAKE.fill}
        stroke={CAKE.edge}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d={`M29.5 ${rim + 17}L31 ${base - 1}M35 ${rim + 17}V${base - 1}M40.5 ${rim + 17}L39 ${base - 1}M25 ${rim + 30}H45`}
        stroke={CAKE.edge}
        strokeWidth="1.1"
      />
      <path
        d={`M14 ${rim - 2}H56L54 ${rim + 14}Q53.7 ${rim + 17} 51 ${rim + 17}H19Q16.3 ${rim + 17} 16 ${rim + 14}Z`}
        fill={CAKE.fill}
        stroke={CAKE.edge}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <ScoopPile flavors={flavors} y={rim} />
    </Picture>
  )
}

function Cup({ flavors, className }) {
  const rim = pileHeight(flavors) - 4
  const base = rim + 36
  return (
    <Picture height={base + 1} className={className}>
      <ScoopPile flavors={flavors} y={rim + 4} />
      <path
        d={`M9 ${rim}H61L54 ${base - 3}Q53.4 ${base} 50 ${base}H20Q16.6 ${base} 16 ${base - 3}Z`}
        fill={PAPER.fill}
        stroke={PAPER.edge}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d={`M11.9 ${rim + 13}H58.1L56 ${rim + 23}H14Z`} fill={PAPER.stripe} />
      <rect
        x="6"
        y={rim - 3}
        width="58"
        height="6"
        rx="3"
        fill={PAPER.fill}
        stroke={PAPER.edge}
        strokeWidth="1.5"
      />
    </Picture>
  )
}

// A tub with its lid on. The label has a band in each flavor's color, best on top.
function Pint({ flavors, className }) {
  const top = 15
  const bottom = 67
  const band = (bottom - top) / flavors.length
  const left = (y) => 8 + ((y - top) / (bottom - top)) * 3.5
  return (
    <Picture height={69} className={className}>
      {flavors.map((flavor, idx) => {
        const y1 = top + idx * band
        const y2 = y1 + band
        return (
          <path
            key={idx}
            d={`M${left(y1)} ${y1}H${70 - left(y1)}L${70 - left(y2)} ${y2}H${left(y2)}Z`}
            fill={getRatingColor(flavor.rating).fill}
          />
        )
      })}
      <path
        d={`M8 ${top}H62L58.5 ${bottom}H11.5Z`}
        fill="none"
        stroke={getRatingColor(flavors[0]?.rating).edge}
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <circle cx="35" cy="41" r="14" fill="#fff" />
      <Scoop rating={flavors[0]?.rating} x={24.5} y={42} scale={0.3} />
      <path d="M30 43.5L35 52L40 43.5Z" fill={WAFFLE.fill} stroke={WAFFLE.edge} strokeLinejoin="round" />
      <rect x="4" y="3" width="62" height="13" rx="3.5" fill={PAPER.fill} stroke={PAPER.edge} strokeWidth="1.5" />
      <path d="M5 11.5H65" stroke={PAPER.edge} strokeWidth="1.2" />
    </Picture>
  )
}

// A footed glass dish, with fudge and a cherry on the top scoop
function Sundae({ flavors, className }) {
  const rim = pileHeight(flavors) + 10
  const top = rim - 34 - (flavors.length - 1) * SCOOP_STEP
  const base = rim + 41
  return (
    <Picture height={base + 1} className={className}>
      <ScoopPile flavors={flavors} y={rim} />
      <path
        d={`M17 ${top + 14}C20 ${top + 4} 27 ${top - 1} 35 ${top - 1}S50 ${top + 4} 53 ${top + 14}c0 4-4 4-5 0-1 7-6 7-7 1-1 8-8 8-9 0-1 5-6 5-7-1-1 5-8 4-8 0Z`}
        fill={COOKIE.fill}
      />
      <path d={`M35 ${top - 6}Q36 ${top - 11} 41 ${top - 12}`} stroke="#7A3B2A" strokeWidth="1.5" fill="none" />
      <circle cx="35" cy={top - 2} r="5" fill="#D7263D" />
      <path
        d={`M8 ${rim - 3}H62C61 ${rim + 14} 50 ${rim + 23} 39 ${rim + 25}V${rim + 34}Q50 ${rim + 35} 51 ${base}H19Q20 ${rim + 35} 31 ${rim + 34}V${rim + 25}C20 ${rim + 23} 9 ${rim + 14} 8 ${rim - 3}Z`}
        fill={GLASS.fill}
        stroke={GLASS.edge}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d={`M16 ${rim + 4}Q19 ${rim + 13} 27 ${rim + 18}`} stroke="#fff" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    </Picture>
  )
}

// Small cups on a wooden board, one per flavor, best first. More than three get a second board.
function TastingFlight({ flavors, className }) {
  const cupWidth = 22
  const boardHeight = 42
  const perBoard = flavors.length > 3 ? Math.ceil(flavors.length / 2) : flavors.length
  const boards = [flavors.slice(0, perBoard), flavors.slice(perBoard)].filter((b) => b.length > 0)
  return (
    <Picture height={boards.length * boardHeight + 1} className={className}>
      {boards.map((cups, row) => (
        <g key={row} transform={`translate(0 ${row * boardHeight})`}>
          {cups.map((flavor, idx) => {
            const x = 35 - (cups.length * cupWidth) / 2 + idx * cupWidth
            return (
              <g key={idx}>
                <Scoop rating={flavor.rating} x={x - 1.6} y={18} scale={0.36} />
                <path
                  d={`M${x + 1.5} 17H${x + 20.5}L${x + 18} 33H${x + 4}Z`}
                  fill={PAPER.fill}
                  stroke={PAPER.edge}
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
                <path
                  d={`M${x + 2.8} 22.5H${x + 19.2}L${x + 18.5} 27.5H${x + 3.5}Z`}
                  fill={PAPER.stripe}
                />
              </g>
            )
          })}
          <rect x="1" y="33" width="68" height="8" rx="3" fill={WOOD.fill} stroke={WOOD.edge} strokeWidth="1.5" />
          <path d="M8 37H30M38 37H61" stroke={WOOD.edge} strokeWidth="1" strokeLinecap="round" />
        </g>
      ))}
    </Picture>
  )
}

// A layer per flavor between two chocolate cookies, best on top
function IceCreamSandwich({ flavors, className }) {
  const layer = flavors.length === 1 ? 18 : 12
  const bottom = 14 + flavors.length * layer
  return (
    <Picture height={bottom + 14} className={className}>
      {flavors.map((flavor, idx) => {
        const { fill, edge } = getRatingColor(flavor.rating)
        return (
          <rect
            key={idx}
            x="6"
            y={14 + idx * layer}
            width="58"
            height={layer}
            rx="3"
            fill={fill}
            stroke={edge}
            strokeWidth="1.5"
          />
        )
      })}
      {[2, bottom - 1].map((y) => (
        <g key={y}>
          <rect x="3" y={y} width="64" height="13" rx="4" fill={COOKIE.fill} stroke={COOKIE.edge} strokeWidth="1.5" />
          {[13, 24, 35, 46, 57].map((x) => (
            <circle key={x} cx={x} cy={y + 6.5} r="1.6" fill={COOKIE.holes} />
          ))}
        </g>
      ))}
    </Picture>
  )
}

// Keyed by the names in `VESSELS` (src/constants/iceCreamOptions.js)
const PICTURES = {
  'Waffle Cone': WaffleCone,
  'Cake Cone': CakeCone,
  'Sugar Cone': SugarCone,
  Cup,
  Pint,
  Sundae,
  'Tasting Flight': TastingFlight,
  'Ice Cream Sandwich': IceCreamSandwich,
}

/**
 * Stands in for a photo: the vessel the scoop was logged in, holding its best three flavors in
 * their rating colors (six for a tasting flight). A vessel with no picture of its own gets the waffle cone.
 */
export default function VesselPicture({ vessel, flavors, className = '' }) {
  const Drawing = PICTURES[vessel] || WaffleCone
  const shown = Drawing === TastingFlight ? FLIGHT_CUPS_SHOWN : SCOOPS_SHOWN
  return <Drawing flavors={flavors.slice(0, shown)} className={className} />
}

/** The drawing on a soft tile the size of a small photo. */
export function VesselTile({ vessel, flavors }) {
  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-orange-100">
      <VesselPicture vessel={vessel} flavors={flavors} className="h-12 w-12" />
    </div>
  )
}
