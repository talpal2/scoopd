import { useSyncExternalStore } from 'react'
import { formatStoreAddress } from './checkInPlace'

// Links from a shop to the map app the person likes: directions, and the shop's own
// page, which usually has its rating and photos. A website can't see which map app a
// phone uses, so we ask once and remember the answer on the device.
const STORAGE_KEY = 'scoopd_map_app'

const query = (params) => new URLSearchParams(params).toString()
const toCoords = (shop) => `${shop.lat},${shop.lng}`

/**
 * The street address, or '' if any part is missing: without its state, "100 Main St,
 * Springfield" could lead to the wrong town, so directions use the exact spot instead.
 */
function getFullAddress({ name, street, city, region, country }) {
  // Some saved shops have the whole address, or their own name, where the street goes
  const isStreet = /\d/.test(street || '') && street !== name && !street.includes(',')
  if (!isStreet || !city || !region) return ''
  // Some saved cities already end with the state
  const town = city.split(',')[0].trim()
  return [street, town, region, country].filter(Boolean).join(', ')
}

/** Name and address, which is what finds a shop's page. A bare spot has no rating. */
function getNameAndAddress(shop) {
  const address = getFullAddress(shop) || formatStoreAddress(shop)
  return address ? `${shop.name}, ${address}` : toCoords(shop)
}

// These web addresses open the app when it's installed, and its website when it isn't.
// `page` is missing for an app that has no page with ratings to show.
const MAP_APPS = [
  {
    id: 'google',
    name: 'Google Maps',
    directions: (shop) =>
      `https://www.google.com/maps/dir/?${query({
        api: '1',
        destination: getFullAddress(shop) ? getNameAndAddress(shop) : toCoords(shop),
      })}`,
    page: (shop) =>
      `https://www.google.com/maps/search/?${query({ api: '1', query: getNameAndAddress(shop) })}`,
  },
  {
    id: 'apple',
    name: 'Apple Maps',
    appleOnly: true,
    directions: (shop) =>
      `https://maps.apple.com/directions?${query({
        destination: getFullAddress(shop) || toCoords(shop),
      })}`,
    page: (shop) =>
      `https://maps.apple.com/search?${query({ query: shop.name, center: toCoords(shop), span: '0.01,0.01' })}`,
  },
  {
    id: 'waze',
    name: 'Waze',
    directions: (shop) => `https://waze.com/ul?${query({ ll: toCoords(shop), navigate: 'yes' })}`,
  },
]

/** The map apps on this device that can open `kind`: 'directions' or 'page'. */
export function getMapApps(kind) {
  const isApple = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent)
  return MAP_APPS.filter((app) => app[kind] && (isApple || !app.appleOnly))
}

function readMapAppId() {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

/** The app to open `kind` in, or null when we should ask first. */
export function getMapAppFor(kind, savedId = readMapAppId()) {
  const apps = getMapApps(kind)
  const saved = apps.find((app) => app.id === savedId)
  // Someone who picked Waze has answered already, so its missing page opens in Google Maps
  return saved || (savedId || apps.length === 1 ? apps[0] : null)
}

const listeners = new Set()

export function rememberMapApp(app) {
  try {
    window.localStorage.setItem(STORAGE_KEY, app.id)
  } catch {
    // Storage is off, so we ask again next time
  }
  listeners.forEach((listener) => listener())
}

function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The id of the map app picked on this device, or null. */
export const useMapAppId = () => useSyncExternalStore(subscribe, readMapAppId)
