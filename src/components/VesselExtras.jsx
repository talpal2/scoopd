// The extras drawn on a vessel's picture. Only the app's own ones have a drawing, keyed by their
// names in `EXTRA_GROUPS` (src/constants/iceCreamOptions.js); typed ones show in words only.

const CHOCOLATE = { fill: '#6B3E2B', edge: '#4A281A' }
const AMBER = { fill: '#D98A2B', edge: '#A8621A' }

const SHELLS = {
  'Chocolate shell': CHOCOLATE,
  'Cherry shell': { fill: '#D7263D', edge: '#A31529' },
  'Butterscotch shell': AMBER,
}
const SAUCES = { 'Hot fudge': CHOCOLATE, Caramel: AMBER }
const SPRINKLES = {
  'Rainbow sprinkles': ['#E6007A', '#FFC93C', '#3DA5D9', '#57B96A', '#FFFFFF', '#F47B20'],
  'Chocolate sprinkles': ['#4A281A', '#7A4A34'],
}
const MIX_INS = {
  'Cookie dough': ['#E3BE8A'],
  Oreo: ['#2F2320'],
  Brownie: ['#5A3222'],
  'Candy pieces': ['#F47B20', '#3DA5D9', '#FFC93C'],
  'Peanut butter cups': ['#7A4A34', '#D9A066'],
  'Gummy bears': ['#E0393E', '#57B96A', '#FFC93C'],
}
const CRUMBLES = { Nuts: ['#C98F52', '#A66E35'], Fruit: ['#D7263D', '#5B6FC4'] }

const SPRINKLE_SPOTS = [
  [22, -22, 30], [31, -28, -40], [42, -27, 20], [50, -18, 70], [37, -20, -20],
  [27, -13, 80], [46, -10, -35], [18, -11, -20], [36, -9, 40],
]
const BIT_SPOTS = [[22, -20], [33, -27], [45, -22], [28, -10], [41, -11], [52, -9], [36, -18]]
// Between the bits, so nuts and mix-ins don't land on each other
const CRUMBLE_SPOTS = [[27, -25], [40, -28], [51, -16], [18, -13], [34, -13], [46, -5], [39, -22]]

const findAll = (drawings, extras) =>
  extras.filter(({ name }) => Object.hasOwn(drawings, name)).map(({ name }) => drawings[name])
const has = (extras, name) => extras.some((extra) => extra.name === name)

export function CherryOnTop({ x = 35, y }) {
  return (
    <>
      <path d={`M${x} ${y - 4}Q${x + 1} ${y - 9} ${x + 6} ${y - 10}`} stroke="#7A3B2A" strokeWidth="1.5" fill="none" />
      <circle cx={x} cy={y} r="5" fill="#D7263D" />
    </>
  )
}

function Bits({ spots, colors }) {
  return spots.map(([x, y], idx) => (
    <path
      key={idx}
      d={`M${x - 3} ${y}l3-3 3.4 2-1 3.4-4 .6Z`}
      fill={colors[idx % colors.length]}
      stroke="#2A1A24"
      strokeOpacity="0.3"
      strokeWidth="0.7"
    />
  ))
}

/**
 * The extras on a scoop, in the same place and size as that `Scoop`. `isSmooth` is for a
 * milkshake, whose mix-ins are blended and whose cream and cherry are always drawn.
 */
export function ScoopExtras({ extras, y, x = 0, scale = 1, isSmooth = false }) {
  const shell = findAll(SHELLS, extras)[0]
  const mixIns = findAll(MIX_INS, extras).flat()
  const crumbles = findAll(CRUMBLES, extras).flat()
  const sprinkles = findAll(SPRINKLES, extras).flat()
  const cream = has(extras, 'Whipped cream')
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      {!isSmooth && mixIns.length > 0 && <Bits spots={BIT_SPOTS} colors={mixIns} />}
      {!isSmooth && shell && (
        <>
          <path
            d="M10.4 -4C10 -23 21 -34 35 -34S60 -23 59.6 -4C57 0 53 -1 51 -5 48 1 43 1 41 -4 37 2 32 1 30 -4 27 1 22 0 20 -5 17 0 12 0 10.4 -4Z"
            fill={shell.fill}
            stroke={shell.edge}
            strokeWidth="1.5"
          />
          <path d="M19 -18Q22 -26 30 -28" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity="0.55" fill="none" />
        </>
      )}
      {findAll(SAUCES, extras).map(({ fill, edge }, idx) => (
        <path
          key={fill}
          // A second sauce is mirrored and smaller, so both can be seen
          transform={idx > 0 ? 'translate(61 -8) scale(-0.75 0.75)' : undefined}
          d="M16 -23C21 -31 28 -33 35 -33S50 -31 54 -23C55 -18 51 -15 49 -20 47 -23 45 -20 45 -15 45 -9 39 -9 39 -15 38 -20 34 -20 33 -16 32 -11 27 -12 27 -17 26 -22 23 -21 21 -17 18 -15 15 -18 16 -23Z"
          fill={fill}
          stroke={edge}
          strokeWidth="1.2"
        />
      ))}
      {crumbles.length > 0 && <Bits spots={CRUMBLE_SPOTS} colors={crumbles} />}
      {sprinkles.length > 0 &&
        SPRINKLE_SPOTS.map(([cx, cy, turn], idx) => (
          <rect
            key={idx}
            x={cx - 2.6}
            y={cy - 1.1}
            width="5.2"
            height="2.2"
            rx="1.1"
            fill={sprinkles[idx % sprinkles.length]}
            transform={`rotate(${turn} ${cx} ${cy})`}
          />
        ))}
      {!isSmooth && cream && (
        <path
          d="M22 -28C18 -33 23 -37 27 -36C27 -41 32 -44 35 -44S43 -41 43 -36C47 -37 52 -33 48 -28C44 -25 26 -25 22 -28Z"
          fill="#FFFDF8"
          stroke="#D9A9BC"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      )}
      {!isSmooth && has(extras, 'Cherry') && <CherryOnTop y={cream ? -46 : -36} />}
    </g>
  )
}

/** Chocolate around the top of a cone: between `left` and `right` at the rim, down to `bottom`. */
export function ConeDip({ extras, left, right, top, bottom, slant = 0 }) {
  if (!has(extras, 'Chocolate-dipped cone')) return null
  const l = left + slant
  const r = right - slant
  const step = (r - l) / 4
  return (
    <path
      d={`M${left} ${top}H${right}L${r} ${bottom}q${-step / 2} 5 ${-step} 0t${-step} 0t${-step} 0t${-step} 0Z`}
      fill={CHOCOLATE.fill}
      stroke={CHOCOLATE.edge}
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  )
}
