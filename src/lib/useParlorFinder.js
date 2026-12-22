import { useCallback, useRef, useState } from 'react'
import { getCurrentCoords } from './useNearbyParlors'
import { geocodeLocationQuery, reverseGeocodeAddress } from './parlorSearch'
import {
  buildAddressPreview,
  findLikelyDuplicates,
  getSpotStreet,
  isSameMakerLocation,
} from './makerMatching'

const MAX_MATCHES = 6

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
  }, [])

  const openCustom = useCallback((open = true) => {
    setCustomOpen(open)
    setDuplicates(null)
    setMessage('')
  }, [])

  async function searchByName({ name, makers = [], near = null }) {
    const query = name.trim()
    if (query.length < 2) {
      setMessage('Type the parlor’s name first.')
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
      const places = await geocodeLocationQuery(query, controller.signal, near)
      if (controller.signal.aborted) return

      const found = [
        ...savedMakers.map(toSavedMatch),
        ...(places || [])
          .map(toPlaceMatch)
          .filter(
            (place) =>
              place &&
              !savedMakers.some((m) =>
                isSameMakerLocation(m, { ...place, address: place.street })
              )
          ),
      ].slice(0, MAX_MATCHES)
      setMatches(found)
      if (found.length === 0) {
        setMessage(
          'No parlors found with that name. Try adding the city, like “Hila San Francisco”.'
        )
      }
    } catch (err) {
      if (controller.signal.aborted) return
      setMessage(err.message || 'Could not search for parlors.')
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
        setSearching(false)
        setHasSearched(true)
      }
    }
  }

  const clearDuplicates = useCallback(() => setDuplicates(null), [])

  /** Shows parlors the typed one may already be. True if there are any. */
  function checkDuplicates({ candidate, makers = [], spots = [] }) {
    const savedPlaces = makers.filter(
      (m) => m.address && m.type !== 'packaged_brand'
    )
    const exact = savedPlaces.find((m) => isSameMakerLocation(m, candidate))
    const unsaved = [...spots.map(toSpotMatch), ...matches]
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
    setLocating(true)
    try {
      const coords = await getCurrentCoords()
      const found = await reverseGeocodeAddress(coords)
      setMessage(
        found
          ? 'This is the address where you are right now. Check that it’s the parlor’s before saving.'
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
    checkDuplicates,
    clearDuplicates,
    openCustom,
    resetFinder,
    searchByName,
    findCurrentAddress,
  }
}
