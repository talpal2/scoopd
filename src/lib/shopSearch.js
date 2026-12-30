import { useEffect, useMemo, useState } from 'react'
import { PACKAGED_BRAND_CATALOG } from '../constants/iceCreamBrands'
import { distanceMeters } from './geoDistance'
import { couldSellIceCream, isIceCreamShop } from './iceCreamFilter'
import { getSpotStreet, isLikelySameShop } from './makerMatching'
import { getCoordsWithoutAsking, getLastArea, getLastScoopArea } from './myLocation'
import { searchPlacesByName } from './parlorSearch'

// Enough letters to be worth looking up. The map itself waits for a longer pause,
// in `searchPlacesByName`, because each lookup uses one of the free daily credits.
const MIN_MAP_LETTERS = 3
const TYPING_PAUSE_MS = 200
const MAX_LISTED_SHOPS = 5
// From the map, on top of the listed ones already showing
const MAX_MORE_SHOPS = 3
const NOTHING_FOUND = { spots: [], known: [] }

// What people call big chains, by the letters alone ("B&J" is "bj")
const NICKNAMES = { dq: 'Dairy Queen', bj: 'Ben & Jerry’s' }

/** Lowercase words without accents or apostrophes, so "jerrys" finds "Jerry's". */
function toSearchWords(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/\bicecream\b/g, 'ice cream')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && word !== 'and' && word !== 'n')
}

/** "dq" as "Dairy Queen"; anything else as typed. */
function getFullName(query) {
  return NICKNAMES[toSearchWords(query).join('')] || query
}

/** Saved shops with every typed word in their name, address or kind. */
export function searchMakers(makers, query, getKindLabel) {
  const words = toSearchWords(getFullName(query))
  if (words.length === 0) return makers
  return makers.filter((m) => {
    const text = toSearchWords(
      [m.name, m.address, m.city, m.country, getKindLabel(m.type)].join(' ')
    ).join(' ')
    return words.every((word) => text.includes(word))
  })
}

function getMeters(here, place) {
  if (!here || place.lat == null || place.lng == null) return null
  return distanceMeters(here.lat, here.lng, Number(place.lat), Number(place.lng))
}

/**
 * Puts the closest first and adds `distanceMeters`, unless `here` is only a rough
 * area. Without a location, keeps the order.
 */
export function sortByDistance(places, here) {
  const measured = places.map((place) => ({
    ...place,
    distanceMeters: getMeters(here, place),
  }))
  if (!here) return measured
  measured.sort(
    (a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity)
  )
  return here.isRough
    ? measured.map((place) => ({ ...place, distanceMeters: null }))
    : measured
}

/** A map result as a shop that can be saved, or null for towns, streets and the like. */
export function toShopSpot(place) {
  const spot = {
    id: place.id,
    name: String(place.placeName || '').trim(),
    categories: place.categories,
    street: place.streetAddress,
    city: place.city,
    region: place.state,
    country: place.country,
    lat: place.lat,
    lng: place.lng,
  }
  return spot.name && getSpotStreet(spot) && spot.city ? spot : null
}

/** "ben & jerrys" as "Ben & Jerry's" when we know the name, since maps can be picky. */
function getMapQuery(query, makers) {
  const toKey = (value) => toSearchWords(value).join('')
  const key = toKey(query)
  const saved = makers.find((m) => toKey(m.name) === key)
  const brand = PACKAGED_BRAND_CATALOG.find((entry) =>
    [entry.name, ...(entry.aliases || [])].some((name) => toKey(name) === key)
  )
  return saved?.name || brand?.name || query
}

/**
 * Places found by name as { spots, known }: up to `limit` new shops, and the
 * `makers` that are among them. A shop someone has already logged keeps its saved
 * entry, and its scoops.
 */
function sortPlaces(places, { makers, here, limit }) {
  const known = new Set()
  const spots = places
    .map(toShopSpot)
    .filter((spot) => spot && couldSellIceCream(spot))
    .filter((spot) => {
      const saved = makers.filter((m) =>
        isLikelySameShop(m, { ...spot, address: spot.street })
      )
      saved.forEach((m) => known.add(m))
      return saved.length === 0
    })
  // Ice cream shops first, then other places that sell food
  const closest = sortByDistance(spots, here)
    .sort((a, b) => isIceCreamShop(b) - isIceCreamShop(a))
    .slice(0, limit)
    .map((spot) => ({ ...spot, isMapSpot: true }))
  return { spots: closest, known: [...known] }
}

/**
 * `onFirst` gets the shops from our own list while the map is still being asked,
 * except outside the US, where the map's shops matter more.
 */
async function findShops({ query, makers, here, signal, onFirst }) {
  let listed = []
  let first = NOTHING_FOUND
  const places = await searchPlacesByName(getMapQuery(query, makers), {
    signal,
    near: here,
    asYouType: true,
    onListed: (found) => {
      listed = found
      first = sortPlaces(found, { makers, here, limit: MAX_LISTED_SHOPS })
      onFirst(first)
    },
  })
  // Sorted apart, so ice cream shops across the ocean don't push out a café nearby
  const more = sortPlaces(
    places.filter((place) => !place.isListed),
    { makers, here, limit: listed.length > 0 ? MAX_MORE_SHOPS : MAX_LISTED_SHOPS }
  )
  const rest = sortPlaces(
    places.filter((place) => place.isListed && !listed.includes(place)),
    { makers, here, limit: MAX_LISTED_SHOPS }
  )
  return {
    spots: [...first.spots, ...more.spots, ...rest.spots],
    known: [...new Set([...first.known, ...more.known, ...rest.known])],
  }
}

/**
 * The shop search in Log and Edit: one list of `savedShops` and, marked with
 * `isMapSpot`, shops from the map that aren't in `makers` yet. Closest first,
 * going by the area the device was last in, or the person's newest scoop, until the
 * phone gives its exact location. With none of those, shops from the list or the map
 * come first, with their saved entry if they have one, then shops only typed in.
 * `searchingMap` is false at home and for the shop already picked. At home,
 * `brandsFirst` puts store-bought brands above the shops. `near` is a place to search
 * around instead of the person, like the city picked in the Shops tab.
 */
export function useShopSearch({
  userId,
  query,
  savedShops,
  makers,
  isOpen,
  searchingMap,
  brandsFirst = false,
  near = null,
}) {
  const [area, setHere] = useState(getLastArea)
  const here = near || area
  const [found, setFound] = useState({ query: '', isDone: true, ...NOTHING_FOUND })
  const text = getFullName(query.trim())
  const canSearchMap =
    isOpen && searchingMap && toSearchWords(text).join('').length >= MIN_MAP_LETTERS

  // As soon as the form opens, so the area is known before the first letter, and
  // again with each search in case they shared their location in between
  useEffect(() => {
    let active = true
    getCoordsWithoutAsking().then((coords) => {
      if (active && coords) setHere(coords)
    })
    return () => {
      active = false
    }
  }, [isOpen])

  useEffect(() => {
    if (getLastArea()) return
    let active = true
    getLastScoopArea(userId).then((area) => {
      if (active) setHere((current) => current || area)
    })
    return () => {
      active = false
    }
  }, [userId])

  useEffect(() => {
    if (!canSearchMap) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      let result = NOTHING_FOUND
      try {
        result = await findShops({
          query: text,
          makers,
          here,
          signal: controller.signal,
          onFirst: (first) => {
            result = first
            if (controller.signal.aborted) return
            setFound({ query: text, isDone: false, ...first })
          },
        })
      } catch {
        // The saved shops are still there without the map
      }
      if (!controller.signal.aborted) setFound({ query: text, isDone: true, ...result })
    }, TYPING_PAUSE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [canSearchMap, text, makers, here])

  const { spots, known } =
    canSearchMap && found.query === text ? found : NOTHING_FOUND
  const shops = useMemo(() => {
    // Shops people typed in themselves come last when there's no distance to go by
    const typedIn = savedShops.filter((shop) => !known.some((m) => m.id === shop.id))
    const sorted = sortByDistance([...known, ...spots, ...typedIn], here)
    if (!brandsFirst) return sorted
    const isBrand = (shop) => shop.type === 'packaged_brand'
    return sorted.sort((a, b) => isBrand(b) - isBrand(a))
  }, [savedShops, spots, known, here, brandsFirst])

  return {
    shops,
    here,
    loadingMap: canSearchMap && !(found.query === text && found.isDone),
  }
}
