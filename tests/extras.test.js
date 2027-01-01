import { describe, expect, test } from 'vitest'
import { EXTRA_GROUPS } from '../src/constants/iceCreamOptions'
import {
  addTypedExtra,
  describeExtras,
  getExtras,
  getGroupExtras,
  toggleExtra,
  withExtras,
} from '../src/lib/extras'
import { getCheckInFlavorEntries, getFlavorSummary } from '../src/lib/flavorBreakdown'
import { makeScoop } from './makeScoop'

const fudge = { kind: 'topping', name: 'Hot fudge' }
const oreo = { kind: 'mix-in', name: 'Oreo' }
const shell = { kind: 'dipped', name: 'Chocolate shell' }
const honeycomb = { kind: 'mix-in', name: 'honeycomb' }

describe('saving', () => {
  test('extras come back from a saved scoop, and change nothing about its flavors', () => {
    const plain = makeScoop({ separately: { Mint: 4, Fudge: 5 } })
    const scoop = { ...plain, flavor_breakdown: withExtras(plain.flavor_breakdown, [fudge]) }
    expect(getExtras(scoop)).toEqual([fudge])
    expect(getCheckInFlavorEntries(scoop)).toEqual(getCheckInFlavorEntries(plain))
    expect(getFlavorSummary(scoop)).toEqual(getFlavorSummary(plain))
  })

  test('a scoop without extras is saved as before', () => {
    const breakdown = { mode: 'single', items: [] }
    expect(withExtras(breakdown, [])).toEqual(breakdown)
  })

  test('older and damaged scoops have none', () => {
    expect(getExtras(makeScoop())).toEqual([])
    const broken = { flavor_breakdown: { extras: [null, { kind: 'topping' }, { name: 'x' }, oreo] } }
    expect(getExtras(broken)).toEqual([oreo])
  })
})

describe('picking', () => {
  test('a second tap takes it off', () => {
    expect(toggleExtra(toggleExtra([fudge], oreo), fudge)).toEqual([oreo])
  })

  test('a typed one joins its own group', () => {
    const extras = addTypedExtra([fudge], 'mix-in', '  honeycomb ')
    expect(extras).toEqual([fudge, honeycomb])
    const [toppings, mixIns] = EXTRA_GROUPS.map((group) => getGroupExtras(group, extras))
    expect(mixIns.at(-1)).toEqual(honeycomb)
    expect(toppings).not.toContainEqual(honeycomb)
  })

  test('typing one that has a button picks the button, and never twice', () => {
    expect(addTypedExtra([], 'mix-in', 'oreo')).toEqual([oreo])
    expect(addTypedExtra([oreo], 'mix-in', 'OREO')).toEqual([oreo])
    expect(addTypedExtra([oreo], 'mix-in', '  ')).toEqual([oreo])
  })
})

describe('the words on a card', () => {
  test('read as a sentence, dips first', () => {
    expect(describeExtras([])).toBe('')
    expect(describeExtras([fudge])).toBe('with hot fudge')
    expect(describeExtras([fudge, honeycomb, shell])).toBe(
      'with chocolate shell, honeycomb and hot fudge'
    )
  })

  test('the same thing in two groups is said once', () => {
    expect(describeExtras([oreo, { kind: 'topping', name: 'oreo' }])).toBe('with oreo')
  })
})
