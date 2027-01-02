import { distanceMeters } from './geoDistance'

// Remembers place lookups on this device. The map services only allow so many
// free lookups, and shops rarely move, so there's no need to ask twice.

// Raise this when the saved format or the ice cream filter changes, so results
// saved under the old rules aren't shown.
const STORAGE_PREFIX = 'scoopd_places_v2_'
const SAME_AREA_METERS = 200

const memory = new Map()

function load(name) {
  if (memory.has(name)) return memory.get(name)
  let entries = []
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_PREFIX + name))
    if (Array.isArray(saved)) entries = saved
  } catch {
    // Private browsing or damaged data: start fresh
  }
  memory.set(name, entries)
  return entries
}

function save(name, entries) {
  memory.set(name, entries)
  try {
    localStorage.setItem(STORAGE_PREFIX + name, JSON.stringify(entries))
  } catch {
    // Storage is full or off: this visit still remembers it
  }
}

function createCache(name, { maxEntries, isMatch }) {
  return {
    get(key) {
      const now = Date.now()
      const entry = load(name).find((e) => e.expires > now && isMatch(e.key, key))
      return entry ? entry.value : null
    },
    set(key, value, ttlMs) {
      const now = Date.now()
      const others = load(name).filter(
        (e) => e.expires > now && !isMatch(e.key, key)
      )
      save(
        name,
        [{ key, value, expires: now + ttlMs }, ...others].slice(0, maxEntries)
      )
    },
  }
}

/** Keyed by { lat, lng }; anywhere within a couple of blocks counts as the same. */
export function createAreaCache(name, maxEntries = 15) {
  return createCache(name, {
    maxEntries,
    isMatch: (a, b) =>
      distanceMeters(a.lat, a.lng, b.lat, b.lng) <= SAME_AREA_METERS,
  })
}

/** Keyed by exact text. */
export function createTextCache(name) {
  return createCache(name, { maxEntries: 60, isMatch: (a, b) => a === b })
}
