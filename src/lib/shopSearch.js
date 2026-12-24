import { useEffect, useMemo, useState } from 'react'
import { PACKAGED_BRAND_CATALOG } from '../constants/iceCreamBrands'
import { distanceMeters } from './geoDistance'
import { couldSellIceCream, isIceCreamShop } from './iceCreamFilter'
import { getSpotStreet, isLikelySameShop } from './makerMatching'
import { getCoordsWithoutAsking } from './myLocation'
import { searchPlacesByName } from './parlorSearch'

// Each map lookup uses one of the free daily credits, so wait for a pause in
// typing and for enough letters to be worth looking up.
const MIN_MAP_LETTERS = 3
const TYPING_PAUSE_MS = 600
const MAX_MAP_SHOPS = 5
const NOTHING_FOUND = { spots: [], known: [] }

/** Lowercase words without accents or apostrophes, so "jerrys" finds "Jerry's". */
function toSearchWords(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && word !== 'and' && word !== 'n')
}

/** Saved shops with every typed word in their name, address or kind. */
export function searchMakers(makers, query, getKindLabel) {
  const words = toSearchWords(query)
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

/** Adds `distanceMeters` and puts the closest first; without a location, keeps the order. */
function sortByDistance(places, here) {
  const measured = places.map((place) => ({
    ...place,
    distanceMeters: getMeters(here, place),
  }))
  if (!here) return measured
  return measured.sort(
    (a, b) => (a.distanceMeters ?? Infinity) - (b.distanceMeters ?? Infinity)
  )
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

async function searchMap({ query, makers, here, signal }) {
  const places = await searchPlacesByName(getMapQuery(query, makers), {
    signal,
    near: here,
    asYouType: true,
  })
  // A shop someone has already logged keeps its saved entry, and its scoops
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
  const newSpots = sortByDistance(spots, here)
    .sort((a, b) => isIceCreamShop(b) - isIceCreamShop(a))
    .slice(0, MAX_MAP_SHOPS)
    .map((spot) => ({ ...spot, isMapSpot: true }))
  return { spots: newSpots, known: [...known] }
}

/**
 * The shop search in Log and Edit: one list of `savedShops` and, marked with
 * `isMapSpot`, shops from the map that aren't in `makers` yet. Closest first when
 * the phone already shares its location. Otherwise shops from the list or the map
 * come first, with their saved entry if they have one, then shops only typed in.
 * `searchingMap` is false at home and for the shop already picked. At home,
 * `brandsFirst` puts store-bought brands above the shops.
 */
export function useShopSearch({
  query,
  savedShops,
  makers,
  isOpen,
  searchingMap,
  brandsFirst = false,
}) {
  const [here, setHere] = useState(null)
  const [found, setFound] = useState({ query: '', ...NOTHING_FOUND })
  const text = query.trim()
  const canSearchMap =
    isOpen && searchingMap && toSearchWords(text).join('').length >= MIN_MAP_LETTERS

  useEffect(() => {
    if (!isOpen) return
    let active = true
    getCoordsWithoutAsking().then((coords) => {
      if (active) setHere(coords)
    })
    return () => {
      active = false
    }
  }, [isOpen])

  useEffect(() => {
    if (!canSearchMap) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      let result = NOTHING_FOUND
      try {
        result = await searchMap({ query: text, makers, here, signal: controller.signal })
      } catch {
        // The saved shops are still there without the map
      }
      if (!controller.signal.aborted) setFound({ query: text, ...result })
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
    loadingMap: canSearchMap && found.query !== text,
  }
}
