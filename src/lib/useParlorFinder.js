import { useCallback, useRef, useState } from 'react'
import { getCurrentCoords } from './myLocation'
import { couldSellIceCream, isIceCreamShop } from './iceCreamFilter'
import {
  distanceMeters,
  geocodeLocationQuery,
  reverseGeocodeAddress,
  searchPlacesByName,
} from './parlorSearch'
import { searchListedShops } from './shopDirectory'
import {
  buildAddressPreview,
  canCompareStreet,
  findLikelyDuplicates,
  getAddressDifference,
  getSpotStreet,
  isLikelySameShop,
  isSameMakerLocation,
  isSameStreet,
  normalizeLocationKey,
} from './makerMatching'

const MAX_MATCHES = 6
const CITY_RADIUS_METERS = 50000

function isSameCity(a, b) {
  const [cityA, cityB] = [a, b].map((city) => normalizeLocationKey({ city }).city)
  return Boolean(cityA) && cityA === cityB
}

/** Maps can file an address under another city name, like Brooklyn or New York. */
async function findNearCity(places, city, country) {
  if (places.length === 0) return null
  const query = [city, country].filter(Boolean).join(', ')
  const [center] = (await geocodeLocationQuery(query)) || []
  if (!center) return null
  return places.find(
    (place) =>
      distanceMeters(center.lat, center.lng, place.lat, place.lng) <=
      CITY_RADIUS_METERS
  )
}

function toSavedMatch(maker) {
  return {
    id: `maker-${maker.id}`,
    name: maker.name,
    previewText: buildAddressPreview({
      streetAddress: maker.address,
      city: maker.city,
      country: maker.country,
      name: maker.name,
    }),
    sourceLabel: 'Saved',
    maker,
  }
}

/** A named place with a full address, or null for towns, streets and the like. */
function toPlaceMatch(place) {
  return toSpotMatch({
    id: place.id,
    name: String(place.placeName || '').trim(),
    categories: place.categories,
    street: place.streetAddress,
    city: place.city,
    region: place.state,
    country: place.country,
    lat: place.lat,
    lng: place.lng,
  })
}

function toSpotMatch(spot) {
  const street = getSpotStreet(spot)
  if (!spot.name || !street || !spot.city) return null
  return {
    ...spot,
    previewText: buildAddressPreview({
      streetAddress: street,
      city: [spot.city, spot.region].filter(Boolean).join(', '),
      country: spot.country,
    }),
    sourceLabel: '+ Add',
  }
}

/**
 * State for finding a parlor by name. Adding one by hand is offered only after
 * a search, so it stays the last resort.
 */
export function useParlorFinder() {
  const [matches, setMatches] = useState([])
  const [searching, setSearching] = useState(false)
  const [locating, setLocating] = useState(false)
  const [message, setMessage] = useState('')
  const [hasSearched, setHasSearched] = useState(false)
  const [customOpen, setCustomOpen] = useState(false)
  // Parlors a hand-typed one may already be: { matches, isExact }
  const [duplicates, setDuplicates] = useState(null)
  // True when the map doesn't know the typed address
  const [addressUnknown, setAddressUnknown] = useState(false)
  const controllerRef = useRef(null)

  const resetFinder = useCallback(() => {
    controllerRef.current?.abort()
    controllerRef.current = null
    setMatches([])
    setSearching(false)
    setLocating(false)
    setMessage('')
    setHasSearched(false)
    setCustomOpen(false)
    setDuplicates(null)
    setAddressUnknown(false)
  }, [])

  const openCustom = useCallback((open = true) => {
    setCustomOpen(open)
    setDuplicates(null)
    setAddressUnknown(false)
    setMessage('')
  }, [])

  async function searchByName({ name, makers = [], near = null }) {
    const query = name.trim()
    if (query.length < 2) {
      setMessage('Type the shop’s name first.')
      return
    }

    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller
    setMessage('')
    setMatches([])
    setSearching(true)
    try {
      const savedMakers = makers.filter(
        (m) => m.address && m.name.toLowerCase().includes(query.toLowerCase())
      )
      const places = await searchPlacesByName(query, { signal: controller.signal, near })
      if (controller.signal.aborted) return

      const found = [
        ...savedMakers.map(toSavedMatch),
        ...places
          .map(toPlaceMatch)
          .filter(
            (place) =>
              place &&
              couldSellIceCream(place) &&
              !savedMakers.some((m) =>
                isLikelySameShop(m, { ...place, address: place.street })
              )
          )
          // Ice cream shops first, then other places that sell food
          .sort((a, b) => isIceCreamShop(b) - isIceCreamShop(a)),
      ].slice(0, MAX_MATCHES)
      setMatches(found)
      if (found.length === 0) {
        setMessage(
          'No shops found with that name. Try adding the city, like “Hila San Francisco”.'
        )
      }
    } catch (err) {
      if (controller.signal.aborted) return
      setMessage(err.message || 'Could not search for shops.')
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
        setSearching(false)
        setHasSearched(true)
      }
    }
  }

  const clearChecks = useCallback(() => {
    setDuplicates(null)
    setAddressUnknown(false)
  }, [])

  /**
   * Looks a typed address up on the map. `known` is false when its street isn't
   * there, which also shows the warning; `coords` is the address's pin.
   */
  async function checkAddress({ address, city, country }) {
    setAddressUnknown(false)
    if (!canCompareStreet(address)) return { known: true, coords: null }
    const query = [address, city, country].filter(Boolean).join(', ')
    const places = (await geocodeLocationQuery(query)) || []
    // Closest first, so "12th St" doesn't get the pin of "East 12th St"
    const onStreet = places
      .filter((place) => isSameStreet(address, place.streetAddress))
      .sort(
        (a, b) =>
          getAddressDifference(address, a.streetAddress) -
          getAddressDifference(address, b.streetAddress)
      )
    const found =
      onStreet.find((place) => isSameCity(city, place.city)) ||
      (await findNearCity(onStreet, city, country))
    if (found) {
      return { known: true, coords: { lat: found.lat, lng: found.lng } }
    }
    setDuplicates(null)
    setMessage('')
    setAddressUnknown(true)
    return { known: false, coords: null }
  }

  /** Shows parlors the typed one may already be. True if there are any. */
  async function checkDuplicates({ candidate, makers = [], spots = [] }) {
    const savedPlaces = makers.filter(
      (m) => m.address && m.type !== 'packaged_brand'
    )
    const exact = savedPlaces.find((m) => isSameMakerLocation(m, candidate))
    const listed = exact
      ? []
      : await searchListedShops(`${candidate.name} ${candidate.city}`).catch(() => [])
    const unsaved = [
      ...listed.map(toPlaceMatch),
      ...spots.map(toSpotMatch),
      ...matches,
    ]
      .filter((spot) => spot && !spot.maker)
      .map((spot) => ({ ...spot, address: spot.street }))
      .filter(
        (spot, index, all) =>
          !savedPlaces.some((m) => isSameMakerLocation(m, spot)) &&
          all.findIndex((other) => isSameMakerLocation(other, spot)) === index
      )
    const likely = exact
      ? [exact]
      : findLikelyDuplicates(candidate, [...savedPlaces, ...unsaved])
    if (likely.length === 0) {
      setDuplicates(null)
      return false
    }
    setMessage('')
    setAddressUnknown(false)
    setDuplicates({
      isExact: Boolean(exact),
      matches: likely.map((place) =>
        place.sourceLabel ? place : toSavedMatch(place)
      ),
    })
    return true
  }

  /** Address where the person is standing, or null (with a message) if unknown. */
  async function findCurrentAddress() {
    setMessage('')
    setDuplicates(null)
    setAddressUnknown(false)
    setLocating(true)
    try {
      const coords = await getCurrentCoords()
      const found = await reverseGeocodeAddress(coords)
      setMessage(
        found
          ? 'This is the address where you are right now. Check that it’s the shop’s before saving.'
          : 'We couldn’t find an address where you are. Type it in below.'
      )
      return found ? { ...found, coords } : null
    } catch {
      setMessage('We can’t see your location. Turn it on, or type the address below.')
      return null
    } finally {
      setLocating(false)
    }
  }

  return {
    matches,
    searching,
    locating,
    message,
    setMessage,
    hasSearched,
    customOpen,
    duplicates,
    addressUnknown,
    checkDuplicates,
    checkAddress,
    clearChecks,
    openCustom,
    resetFinder,
    searchByName,
    findCurrentAddress,
  }
}
