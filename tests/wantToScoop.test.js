import { describe, expect, it } from 'vitest'
import {
  buildWant,
  describeWant,
  describeWants,
  findWant,
  getNewInEdit,
  getScoopedWants,
  getScoopShop,
} from '../src/lib/wantToScoop'

// Made-up shops. One thousandth of a degree north is about 111 meters.
const shop = {
  id: 'shop-1', name: 'The Imaginary Scoop', type: 'parlor',
  address: '1 Practice St', city: 'Portland', lat: 45.5, lng: -122.6,
}
// The same shop as the map gives it, before anyone logged there
const onMap = { name: 'The Imaginary Scoop', street: '1 Practice Street', city: 'Portland', lat: 45.5, lng: -122.6 }
const otherBranch = { ...shop, id: 'shop-2', address: '900 Pretend Ave', lat: 45.6 }
const brand = { name: 'Pretend Pints', type: 'packaged_brand', address: 'ignored', lat: 1, lng: 1 }

const shopWant = buildWant(shop)
const lavender = buildWant(onMap, 'Honey Lavender')
const mint = buildWant(shop, 'Mint & Chip')
const wants = [shopWant, lavender, mint]

describe('the Want to Scoop list', () => {
  it('finds a saved flavor or shop, however it was typed or saved', () => {
    expect(findWant(wants, shop)).toBe(shopWant)
    expect(findWant(wants, onMap)).toBe(shopWant)
    expect(findWant(wants, shop, 'honey lavender')).toBe(lavender)
    expect(findWant(wants, shop, 'Mint and Chip')).toBe(mint)
    expect(findWant(wants, shop, 'Vanilla')).toBeUndefined()
    expect(findWant(wants, otherBranch, 'Honey Lavender')).toBeUndefined()
  })

  it('says a flavor with its shop', () => {
    expect(describeWant(lavender)).toBe('Honey Lavender at The Imaginary Scoop')
    expect(describeWant(shopWant)).toBe('The Imaginary Scoop')
  })

  it('says what was just added, with or without the shop', () => {
    expect(describeWants([shopWant])).toBe('The Imaginary Scoop')
    expect(describeWants([lavender])).toBe('Honey Lavender at The Imaginary Scoop')
    expect(describeWants([lavender, mint])).toBe('2 flavors at The Imaginary Scoop')
    expect(describeWants([shopWant, lavender])).toBe('The Imaginary Scoop and Honey Lavender')
    expect(describeWants(wants)).toBe('The Imaginary Scoop and 2 flavors')
  })

  it('saves a brand without a place', () => {
    expect(buildWant(brand, 'Vanilla')).toMatchObject({ address: null, city: null, lat: null, lng: null })
  })

  it("doesn't save homemade scoops", () => {
    const scoopAt = (maker) => ({ flavors: { makers: maker } })
    expect(getScoopShop(scoopAt({ name: 'Homemade' }))).toBeNull()
    expect(getScoopShop(scoopAt(shop))).toBe(shop)
  })
})

describe('taking off what was logged', () => {
  const log = (flavorNames, details) =>
    getScoopedWants(wants, { shop, flavorNames, visitedShop: true, ...details })

  it('takes off the shop and that flavor, and keeps the others', () => {
    expect(log(['Honey Lavender'])).toEqual([shopWant, lavender])
    expect(log(['Vanilla'])).toEqual([shopWant])
  })

  it('counts each flavor of a combo, and several at once', () => {
    expect(log(['Honey Lavender + Mint & Chip'])).toEqual(wants)
    expect(log(['Mint & Chip', 'Honey Lavender'])).toEqual(wants)
  })

  it('takes off a saved combo when both flavors were logged together', () => {
    const combo = buildWant(shop, 'Mint + Fudge')
    const had = getScoopedWants([combo], { shop, flavorNames: ['Mint', 'Fudge'], visitedShop: true })
    expect(had).toEqual([combo])
  })

  it('keeps the shop when the scoop was had at home', () => {
    expect(log(['Honey Lavender'], { visitedShop: false })).toEqual([lavender])
  })

  it('keeps everything after a scoop at another branch', () => {
    expect(log(['Honey Lavender'], { shop: otherBranch })).toEqual([])
  })

  it('takes off a brand had at home', () => {
    const want = buildWant(brand)
    const pint = { shop: { ...brand, id: 'b' }, flavorNames: ['Vanilla'], visitedShop: false }
    expect(getScoopedWants([want], pint)).toEqual([want])
  })
})

describe('editing a scoop', () => {
  const before = {
    flavors: { name: 'Vanilla', makers: shop },
    flavor_breakdown: { mode: 'single', items: [{ name: 'Vanilla', rating: 4 }] },
  }
  const edit = (after) =>
    getScoopedWants(wants, getNewInEdit(before, { shop, visitedShop: true, ...after }))

  it('takes nothing off when the shop and flavor stay the same', () => {
    expect(edit({ flavorNames: ['Vanilla'] })).toEqual([])
  })

  it('takes off a flavor or shop that is new', () => {
    expect(edit({ flavorNames: ['Vanilla', 'Honey Lavender'] })).toEqual([lavender])
    const moved = { ...before, flavors: { name: 'Vanilla', makers: otherBranch } }
    const after = getNewInEdit(moved, { shop, visitedShop: true, flavorNames: ['Vanilla'] })
    expect(getScoopedWants(wants, after)).toEqual([shopWant])
  })
})
