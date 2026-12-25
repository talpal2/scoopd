import { describe, expect, it } from 'vitest'
import { isOddFlavor, isPlainVanilla } from '../src/lib/flavorKinds'

describe('odd flavors', () => {
  it.each([
    'Sweet Corn',
    'Sweet Potato',
    'Olive Oil',
    'Honey Blue Cheese',
    'Jalapeño Lime',
    'Strawberry Black Pepper',
    'Maple Bacon',
    'Tomatoes',
    'Mac & Cheese',
  ])('%s is odd', (name) => expect(isOddFlavor(name)).toBe(true))

  it.each([
    'Candy Corn',
    'Popcorn',
    'Peppermint',
    'Carrot Cake',
    'Chocolate Truffle',
    'Peanut Butter',
    'Pear',
    'Graham Cracker',
    'Purple Yam',
    'Black Sesame',
  ])('%s is not', (name) => expect(isOddFlavor(name)).toBe(false))
})

describe('plain vanilla', () => {
  it.each(['Vanilla', 'vanilla bean', 'French Vanilla', 'Madagascar Vanilla Bean'])(
    '%s is plain',
    (name) => expect(isPlainVanilla(name)).toBe(true)
  )

  it.each(['Vanilla Fudge', 'Vanilla Chai', 'Chocolate', 'Coffee Bean'])('%s is not', (name) =>
    expect(isPlainVanilla(name)).toBe(false)
  )
})
