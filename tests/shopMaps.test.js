import { afterEach, expect, it, vi } from 'vitest'
import { getMapAppFor, getMapApps } from '../src/lib/shopMaps'

const shop = {
  name: "Ben & Jerry's",
  street: '100 Main St',
  city: 'Springfield',
  region: 'IL',
  country: 'United States',
  lat: 39.8,
  lng: -89.64,
}
const useDevice = (userAgent) => vi.stubGlobal('navigator', { userAgent })
const getLink = (id, place, kind = 'directions') =>
  new URL(getMapApps(kind).find((app) => app.id === id)[kind](place))

afterEach(() => vi.unstubAllGlobals())

it('offers Apple Maps only on Apple devices', () => {
  useDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)')
  expect(getMapApps('directions').map((app) => app.id)).toEqual(['google', 'apple', 'waze'])
  useDevice('Mozilla/5.0 (Linux; Android 15; Pixel 9)')
  expect(getMapApps('directions').map((app) => app.id)).toEqual(['google', 'waze'])
})

it('sends the full address', () => {
  useDevice('iPhone')
  const google = getLink('google', shop)
  expect(google.searchParams.get('api')).toBe('1')
  expect(google.searchParams.get('destination')).toBe(
    "Ben & Jerry's, 100 Main St, Springfield, IL, United States"
  )
  expect(getLink('apple', shop).searchParams.get('destination')).toBe(
    '100 Main St, Springfield, IL, United States'
  )
  expect(getLink('waze', shop).searchParams.get('ll')).toBe('39.8,-89.64')
})

it.each([
  ['no state', { region: '' }],
  ['no street number', { street: 'Main St' }],
  ['a whole address in place of a street', { street: '100 Main St, Springfield, IL 62701' }],
  ['the name in place of a street', { name: 'Studio 54', street: 'Studio 54' }],
])('sends the exact spot when there is %s', (_, change) => {
  useDevice('iPhone')
  for (const id of ['google', 'apple']) {
    expect(getLink(id, { ...shop, ...change }).searchParams.get('destination')).toBe('39.8,-89.64')
  }
})

it('names the state once', () => {
  useDevice('iPhone')
  expect(
    getLink('apple', { ...shop, city: 'Springfield, IL' }).searchParams.get('destination')
  ).toBe('100 Main St, Springfield, IL, United States')
})

it('opens a shop page by name, even without the state', () => {
  useDevice('iPhone')
  const saved = { ...shop, region: '', address: '100 Main St' }
  expect(getLink('google', saved, 'page').searchParams.get('query')).toBe(
    "Ben & Jerry's, 100 Main St, Springfield, United States"
  )
  const apple = getLink('apple', saved, 'page').searchParams
  expect([apple.get('query'), apple.get('center')]).toEqual(["Ben & Jerry's", '39.8,-89.64'])
})

it('asks for the map app only when there is a choice to make', () => {
  useDevice('iPhone')
  expect(getMapAppFor('page', null)).toBe(null)
  expect(getMapAppFor('page', 'apple').id).toBe('apple')
  expect(getMapAppFor('directions', 'waze').id).toBe('waze')
  expect(getMapAppFor('page', 'waze').id).toBe('google')
  useDevice('Android')
  expect(getMapAppFor('page', null).id).toBe('google')
  expect(getMapAppFor('directions', null)).toBe(null)
})
