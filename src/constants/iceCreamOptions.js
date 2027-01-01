// Both a style and a vessel; `useMilkshake` keeps the two together
export const MILKSHAKE = 'Milkshake'

export const ICE_CREAM_STYLES = [
  'Traditional Scoop',
  'Gelato',
  'Soft Serve',
  'Custard',
  'Sorbet',
  'Frozen Yogurt',
  MILKSHAKE,
]

export const VESSELS = [
  'Waffle Cone',
  'Cake Cone',
  'Sugar Cone',
  'Cup',
  'Pint',
  'Sundae',
  MILKSHAKE,
  'Tasting Flight',
  'Ice Cream Sandwich',
]

// Has its own button above the other tasting notes, but is saved as one of them
export const DAIRY_FREE_NOTE = 'Dairy-Free'

export const DEFAULT_TASTING_NOTES = [
  'Creamy',
  'Rich',
  'Dense',
  'Airy',
  'Crunchy Mix-ins',
  'Fruity',
  'Refreshing',
  'Too Sweet',
  'Icy',
  'Melts Fast',
  'Worth the Hype',
]

/**
 * What can go with a scoop, in the groups Log and Edit show. `name` is on the button and is what
 * gets saved, `phrase` is how it reads after "with". The no-photo drawings are keyed by these
 * names in `src/components/VesselExtras.jsx`.
 */
export const EXTRA_GROUPS = [
  {
    kind: 'topping',
    label: 'Toppings',
    options: [
      { name: 'Rainbow sprinkles', phrase: 'rainbow sprinkles' },
      { name: 'Chocolate sprinkles', phrase: 'chocolate sprinkles' },
      { name: 'Hot fudge', phrase: 'hot fudge' },
      { name: 'Caramel', phrase: 'caramel' },
      { name: 'Whipped cream', phrase: 'whipped cream' },
      { name: 'Cherry', phrase: 'a cherry' },
      { name: 'Nuts', phrase: 'nuts' },
      { name: 'Fruit', phrase: 'fruit' },
    ],
  },
  {
    kind: 'mix-in',
    label: 'Mix-ins',
    options: [
      { name: 'Cookie dough', phrase: 'cookie dough' },
      { name: 'Oreo', phrase: 'Oreo' },
      { name: 'Brownie', phrase: 'brownie' },
      { name: 'Candy pieces', phrase: 'candy pieces' },
      { name: 'Peanut butter cups', phrase: 'peanut butter cups' },
      { name: 'Gummy bears', phrase: 'gummy bears' },
    ],
  },
  {
    kind: 'dipped',
    label: 'Dipped',
    options: [
      { name: 'Chocolate shell', phrase: 'chocolate shell' },
      { name: 'Cherry shell', phrase: 'cherry shell' },
      { name: 'Butterscotch shell', phrase: 'butterscotch shell' },
      { name: 'Chocolate-dipped cone', phrase: 'a chocolate-dipped cone' },
    ],
  },
]
