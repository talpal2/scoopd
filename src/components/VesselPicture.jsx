import { getRatingColor } from '../constants/ratingColors'
import { ConeDip, ScoopExtras } from './VesselExtras'

const SCOOPS_SHOWN = 3
const FLIGHT_CUPS_SHOWN = 6
const SCOOP_HEIGHT = 34
const SCOOP_STEP = 24 // how far each scoop sits above the one under it

const WAFFLE = { fill: '#EDB36A', edge: '#C9822F' }
const SUGAR = { fill: '#D08F4E', edge: '#9A5B22' }
const CAKE = { fill: '#F7DDAE', edge: '#D3A45F' }
const PAPER = { fill: '#FFFFFF', edge: '#D9A9BC', stripe: '#F9C6D8' }
const GLASS = { fill: '#E3F1F6', edge: '#8FB4C2' }
const WOOD = { fill: '#D9A066', edge: '#A66E35' }
const COOKIE = { fill: '#7A4A34', edge: '#553020', holes: '#553020' }

// `above` is extra room over the top scoop
function Picture({ height, above = 0, className, children }) {
  return (
    <svg viewBox={`0 ${-above} 70 ${height + above}`} className={`shrink-0 ${className}`} aria-hidden="true">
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

// Where the top scoop of a pile on a rim at `y` rests
const topScoopY = (flavors, y) => y - (flavors.length - 1) * SCOOP_STEP

/** How much taller a picture must be for cream and a cherry, when its top scoop rests on `y`. */
function getRoomAbove(extras, y) {
  const has = (name) => extras.some((extra) => extra.name === name)
  const needed = (has('Whipped cream') ? 12 : 0) + (has('Cherry') ? 13 : 0)
  return needed > 0 ? Math.max(0, needed - (y - SCOOP_HEIGHT)) : 0
}

/** Scoops piled on a rim at `y`, best rated on top, with the extras over it. */
function ScoopPile({ flavors, extras, y }) {
  return (
    <>
      {flavors
        .map((flavor, idx) => (
          <Scoop
            key={idx}
            rating={flavor.rating}
            y={y - (flavors.length - 1 - idx) * SCOOP_STEP}
          />
        ))
        .reverse()}
      <ScoopExtras extras={extras} y={topScoopY(flavors, y)} />
    </>
  )
}

// Where the rim goes so that the whole pile fits above it
function pileHeight(flavors) {
  return 14 + flavors.length * SCOOP_STEP
}

function WaffleCone({ flavors, extras, className }) {
  const rim = pileHeight(flavors)
  const tip = rim + 48
  return (
    <Picture height={tip} above={getRoomAbove(extras, topScoopY(flavors, rim))} className={className}>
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
      <ConeDip extras={extras} left={16} right={54} top={rim - 2} bottom={rim + 12} slant={5.5} />
      <ScoopPile flavors={flavors} extras={extras} y={rim} />
    </Picture>
  )
}

// Darker and slimmer than a waffle cone, with a smooth band around the top
function SugarCone({ flavors, extras, className }) {
  const rim = pileHeight(flavors)
  const tip = rim + 52
  return (
    <Picture height={tip} above={getRoomAbove(extras, topScoopY(flavors, rim))} className={className}>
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
      <ConeDip extras={extras} left={17} right={53} top={rim - 2} bottom={rim + 12} slant={2} />
      <ScoopPile flavors={flavors} extras={extras} y={rim} />
    </Picture>
  )
}

// The flat-bottomed wafer kind
function CakeCone({ flavors, extras, className }) {
  const rim = pileHeight(flavors)
  const base = rim + 42
  return (
    <Picture height={base + 1} above={getRoomAbove(extras, topScoopY(flavors, rim))} className={className}>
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
      <ConeDip extras={extras} left={14} right={56} top={rim - 2} bottom={rim + 12} slant={1.8} />
      <ScoopPile flavors={flavors} extras={extras} y={rim} />
    </Picture>
  )
}

function Cup({ flavors, extras, className }) {
  const rim = pileHeight(flavors) - 4
  const base = rim + 36
  return (
    <Picture height={base + 1} above={getRoomAbove(extras, topScoopY(flavors, rim + 4))} className={className}>
      <ScoopPile flavors={flavors} extras={extras} y={rim + 4} />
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

const CHERRY = { kind: 'topping', name: 'Cherry' }

// A footed glass dish, always with a cherry on the top scoop
function Sundae({ flavors, extras, className }) {
  const rim = pileHeight(flavors) + 10
  const extrasAndCherry = [...extras, CHERRY]
  const base = rim + 41
  return (
    <Picture height={base + 1} above={getRoomAbove(extrasAndCherry, topScoopY(flavors, rim))} className={className}>
      <ScoopPile flavors={flavors} extras={extrasAndCherry} y={rim} />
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

// A tall, ridged soda fountain glass on a domed foot, with whipped cream, a cherry and a straw. Its flavors are blended and
// share one rating, so the whole shake is one color.
function Milkshake({ flavors, extras, className }) {
  const { fill, edge } = getRatingColor(flavors[0]?.rating)
  return (
    <Picture height={122} className={className}>
      <path d="M44 38L52 5" stroke={PAPER.edge} strokeWidth="6.5" strokeLinecap="round" />
      <path d="M44 38L52 5" stroke={PAPER.fill} strokeWidth="4" strokeLinecap="round" />
      <path d="M44 38L52 5" stroke="#F26CA2" strokeWidth="4" strokeDasharray="4 4" />
      <path
        d="M15 37C10 29 17 23 23 25C22 17 30 13 35 17C42 14 48 19 46 25C53 23 60 29 55 37Z"
        fill="#FFFDF8"
        stroke={PAPER.edge}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M23 25Q28 30 35 27M46 25Q42 31 36 30" stroke={PAPER.edge} strokeWidth="1.3" strokeLinecap="round" fill="none" />
      <ScoopExtras extras={extras} x={10.5} y={38} scale={0.7} isSmooth />
      <path d="M31 11Q31 5 36 3" stroke="#7A3B2A" strokeWidth="1.5" strokeLinecap="round" fill="none" />
      <circle cx="31" cy="14.5" r="5" fill="#D7263D" />
      <circle cx="29.3" cy="12.8" r="1.2" fill="#fff" opacity="0.8" />
      <path
        d="M13 37H57C57 62 51 84 41 101H29C19 84 13 62 13 37Z"
        fill={GLASS.fill}
        stroke={GLASS.edge}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M16.5 40H53.5C53 62 47.5 80 39 96H31C22.5 80 17 62 16.5 40Z"
        fill={fill}
        stroke={edge}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M28.7 42C29 62 30.5 79 33 92M41.3 42C41 62 39.5 79 37 92"
        stroke={edge}
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.6"
        fill="none"
      />
      <path d="M21.7 46C22.3 58 24.5 69 27.7 79" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.7" fill="none" />
      <path
        d="M29 105H41C49 107 54 113 54 119Q54 121 52 121H18Q16 121 16 119C16 113 21 107 29 105Z"
        fill={GLASS.fill}
        stroke={GLASS.edge}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M31 107Q26 112 25 119M35 107V119M39 107Q44 112 45 119" stroke={GLASS.edge} strokeWidth="1.1" strokeLinecap="round" fill="none" />
      <rect x="27" y="100" width="16" height="5.5" rx="2.75" fill={GLASS.fill} stroke={GLASS.edge} strokeWidth="1.5" />
      <rect x="10" y="34" width="50" height="6" rx="3" fill={GLASS.fill} stroke={GLASS.edge} strokeWidth="1.5" />
    </Picture>
  )
}

/** A little cup of ice cream seen from above. */
function CupFromAbove({ rating, x, y, r }) {
  const { fill, edge } = getRatingColor(rating)
  return (
    <>
      <circle cx={x} cy={y} r={r} fill={PAPER.fill} stroke={PAPER.edge} strokeWidth="1.4" />
      <circle cx={x} cy={y} r={r - 3} fill={fill} stroke={edge} strokeWidth="1.5" />
      <path
        d={`M${x - r * 0.38} ${y - r * 0.05}A${r * 0.4} ${r * 0.4} 0 0 1 ${x + r * 0.05} ${y - r * 0.38}`}
        stroke="#fff"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity="0.75"
        fill="none"
      />
    </>
  )
}

// Little cups on a wooden paddle, seen from above: one per flavor, best first. They sit
// side by side, because a single column looks like a traffic light.
function TastingFlight({ flavors, className }) {
  const columns = flavors.length > 1 ? 2 : 1
  const rows = Math.ceil(flavors.length / columns)
  const step = 26
  const half = columns === 2 ? 31 : 18
  const bottom = 5 + rows * step
  return (
    <Picture height={bottom + 20} className={className}>
      <path
        d={`M${35 - half} 9Q${35 - half} 1 ${43 - half} 1H${27 + half}Q${35 + half} 1 ${35 + half} 9V${bottom - 5}Q${35 + half} ${bottom + 2} ${28 + half} ${bottom + 2}H41V${bottom + 13}Q41 ${bottom + 19} 35 ${bottom + 19}T29 ${bottom + 13}V${bottom + 2}H${42 - half}Q${35 - half} ${bottom + 2} ${35 - half} ${bottom - 5}Z`}
        fill={WOOD.fill}
        stroke={WOOD.edge}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <circle cx="35" cy={bottom + 12.5} r="2" fill={WOOD.edge} />
      {flavors.map((flavor, idx) => {
        const row = Math.floor(idx / columns)
        const aloneInRow = idx === flavors.length - 1 && idx % columns === 0
        const x = columns === 1 || aloneInRow ? 35 : idx % 2 === 0 ? 21 : 49
        return <CupFromAbove key={idx} rating={flavor.rating} x={x} y={17 + row * step} r={11.5} />
      })}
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
  Milkshake,
  'Tasting Flight': TastingFlight,
  'Ice Cream Sandwich': IceCreamSandwich,
}

/**
 * Stands in for a photo: the vessel the scoop was logged in, holding its best three flavors in
 * their rating colors (six for a tasting flight). A vessel with no picture of its own gets the waffle cone.
 * `extras`, from `getExtras`, are drawn on the top scoop. A pint, a tasting flight and an ice cream
 * sandwich have no scoop to put them on.
 */
export default function VesselPicture({ vessel, flavors, extras = [], className = '' }) {
  const Drawing = PICTURES[vessel] || WaffleCone
  const shown = Drawing === TastingFlight ? FLIGHT_CUPS_SHOWN : SCOOPS_SHOWN
  return <Drawing flavors={flavors.slice(0, shown)} extras={extras} className={className} />
}
