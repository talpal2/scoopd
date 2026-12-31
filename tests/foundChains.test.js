import { describe, expect, it } from 'vitest'
import { cleanShops } from '../scripts/shop-list/clean.js'

let count = 0
const place = (name, website, more) => ({
  id: `place-${++count}`,
  name,
  category: 'ice_cream_shop',
  street: `${count} Test St`,
  city: 'Testville',
  state: 'OH',
  lat: 40 + count * 0.05,
  lng: -83.5,
  confidence: 0.99,
  status: 'open',
  websites: website && [website],
  ...more,
})
const times = (n, ...args) => Array.from({ length: n }, () => place(...args))
const chainsOf = (places) => [
  ...new Set(cleanShops(places).filter((s) => s.id.startsWith('place-')).map((s) => s.chain)),
]

describe('chains the monthly update makes by itself', () => {
  it('groups three shops with one name and website', () => {
    const places = [
      ...times(2, 'Zuzu Frozen Custard', 'https://www.zuzucustard.com/a'),
      place('Zuzu Frozen Custard - Dayton', 'http://zuzucustard.com'),
    ]
    expect(chainsOf(places)).toEqual(['zuzucustard.com|Zuzu Frozen Custard'])
    expect(chainsOf(places.slice(0, 2))).toEqual([''])
  })

  it.each([
    ['no website', times(4, 'The Corner Creamery')],
    ['a website without the name', times(4, 'Zuzu Gelato', 'https://facebook.com/zuzu')],
    ['a name that only says what it sells', times(4, 'The Creamery', 'https://thecreamery.com')],
    ['a blocked name', times(4, 'La Michoacana', 'https://lamichoacanameatmarket.com')],
    [
      'a website other shops use too',
      [...times(4, 'Zuzu Gelato', 'https://zuzu.com'), ...times(2, 'Polar Gelato', 'https://zuzu.com')],
    ],
    ['a checked chain on an unknown website', times(4, "Jeni's Ice Cream", 'https://jenis-ohio.com')],
    [
      'one address listed three times',
      times(3, 'Zuzu Gelato', 'https://zuzu.com', { street: '5 Same St' }),
    ],
  ])('doesn’t group shops with %s', (_, places) => {
    expect(chainsOf(places)).toEqual([''])
  })

  it('leaves out far-off shops when others use the name too', () => {
    const near = times(3, 'Zuzu Gelato', 'https://zuzu.com')
    const far = place('Zuzu Gelato', 'https://zuzu.com', { lat: 30, lng: -97, state: 'TX' })
    const others = times(2, 'Zuzu Gelato', 'https://zuzuonmain.com')
    const chains = Object.fromEntries(
      cleanShops([...near, far, ...others]).map((s) => [s.id, s.chain])
    )
    expect(near.map((s) => chains[s.id])).toEqual(Array(3).fill('zuzu.com|Zuzu Gelato'))
    expect([far, ...others].map((s) => chains[s.id])).toEqual(['', '', ''])
  })
})
