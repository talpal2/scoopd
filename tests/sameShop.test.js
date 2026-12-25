import { describe, expect, it } from 'vitest'
import {
  findLikelyDuplicates,
  isLikelySameShop,
  isSameMakerLocation,
  isSameStreet,
} from '../src/lib/makerMatching'

// Made-up addresses. One thousandth of a degree north is about 111 meters.
const handels = {
  name: "Handel's Ice Cream",
  address: '123 Shattuck Avenue',
  city: 'Berkeley',
  lat: 37.87,
  lng: -122.27,
}

describe('telling two shops apart', () => {
  it.each([
    ['the address is shortened', { address: '123 Shattuck Ave' }],
    ['the name is longer', { name: "Handel's Homemade Ice Cream" }],
    ['the apostrophe is missing', { name: 'Handels Ice Cream' }],
    ['the street has a typo', { address: '123 Shatuck Avenue', lat: null, lng: null }],
    ['the address is written another way, at the same spot', { address: 'Main Plaza', lat: 37.8705 }],
  ])('sees one shop when %s', (_, changes) => {
    expect(isLikelySameShop(handels, { ...handels, ...changes })).toBe(true)
  })

  it.each([
    ['another branch of the chain across town', { address: '900 Oak Avenue', lat: 37.9 }],
    ['the same street name in another city', { city: 'Oakland', lat: 37.8 }],
    ['a different shop at the same address', { name: 'Mint Condition' }],
    ['a name that only starts with the same letters', { name: 'Handelson Creamery' }],
  ])('sees two shops for %s', (_, changes) => {
    expect(isLikelySameShop(handels, { ...handels, ...changes })).toBe(false)
  })

  it('works when a shop has no spot on the map', () => {
    const noSpot = { ...handels, lat: null, lng: null }
    expect(isSameMakerLocation(noSpot, { ...noSpot, address: '123 shattuck ave.' })).toBe(true)
    expect(isSameMakerLocation(noSpot, { ...noSpot, address: '125 Shattuck Avenue' })).toBe(false)
  })

  it("doesn't mix up a brand with one of its shops", () => {
    expect(isSameMakerLocation({ name: "Handel's Ice Cream" }, handels)).toBe(false)
  })
})

it.each([
  ['N Main Street', '500 Main St', true],
  ['Shattuck Ave', 'Shatuck Avenue', true],
  ['12th St', '13th St', false],
  ['Oak St', 'Elm St', false],
  ['', 'Elm St', false],
])('streets "%s" and "%s": same is %s', (a, b, isSame) => {
  expect(isSameStreet(a, b)).toBe(isSame)
})

describe('"Is it one of these?" when adding a shop', () => {
  const typed = { name: 'Handles', address: '123 Shattuck Ave', city: 'Berkeley' }

  it('offers a shop with a misspelled name in the same city', () => {
    expect(findLikelyDuplicates({ ...typed, address: '125 Shattuck Ave' }, [handels])).toEqual([handels])
  })

  it('offers any shop at the same address, best match first', () => {
    const other = { ...handels, name: 'Mint Condition' }
    expect(findLikelyDuplicates(typed, [other, handels])).toEqual([handels, other])
  })

  it('leaves out a similar name in another city', () => {
    const farAway = { ...handels, city: 'Chicago' }
    expect(findLikelyDuplicates(typed, [farAway])).toEqual([])
  })
})
