import { describe, expect, test } from 'vitest'
import { cleanShops } from '../scripts/shop-list/clean.js'

const isKept = (name) =>
  cleanShops([
    {
      id: 'test-shop',
      name,
      category: 'ice_cream_shop',
      street: '1 Test St',
      city: 'Testville',
      state: 'OH',
      lat: 40.5,
      lng: -83.5,
      confidence: 0.99,
      status: 'open',
    },
  ]).some((shop) => shop.id === 'test-shop')

describe('the US shop list', () => {
  test.each([
    'Van Leeuwen Ice Cream',
    "Van's Frozen Custard",
    "Van Dyk's Homemade Ice Cream",
    'Scoops on Van Born',
  ])('keeps %s', (name) => {
    expect(isKept(name)).toBe(true)
  })

  test.each(["Joe's Ice Cream Van", 'Ice Cream Vans of Ohio', "Sam's Ice Cream Truck"])(
    'leaves out %s, which has no shop to walk into',
    (name) => {
      expect(isKept(name)).toBe(false)
    }
  )
})
