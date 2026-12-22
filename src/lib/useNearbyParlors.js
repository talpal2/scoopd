import { useCallback, useEffect, useRef, useState } from 'react'
import { distanceMeters, searchNearbyParlors } from './parlorSearch'

const NEARBY_RADIUS_METERS = 3219
const MAX_NEARBY_SPOTS = 12
const REUSE_MS = 1000 * 60 * 10
const REUSE_METERS = 200

// The place services limit how often we can ask, so a recent search from about
// the same spot is reused when the form is opened again.
let lastSearch = null

function getRecentSpots({ lat, lng }) {
  if (!lastSearch || Date.now() - lastSearch.at > REUSE_MS) return null
  const moved = distanceMeters(lat, lng, lastSearch.lat, lastSearch.lng)
  return moved <= REUSE_METERS ? lastSearch.spots : null
}

export function getCurrentCoords() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Location is not supported by your browser.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () =>
        reject(
          new Error(
            'We can’t see your location. Turn it on, or search for the parlor by name.'
          )
        ),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    )
  })
}

/**
 * Finds parlors around the user's current position. Results are kept
 * while the modal is open, so reopening the list doesn't search again.
 */
export function useNearbyParlors() {
  const [nearbyParlors, setNearbyParlors] = useState([])
  const [loadingNearby, setLoadingNearby] = useState(false)
  const [nearbyError, setNearbyError] = useState('')
  const [nearbyCoords, setNearbyCoords] = useState(null)
  const controllerRef = useRef(null)
  const loadedRef = useRef(false)

  const cancelNearby = useCallback(() => {
    controllerRef.current?.abort()
    controllerRef.current = null
    setLoadingNearby(false)
    setNearbyError('')
  }, [])

  const loadNearby = useCallback(async () => {
    if (loadedRef.current || controllerRef.current) return
    const controller = new AbortController()
    controllerRef.current = controller
    setNearbyError('')
    setLoadingNearby(true)

    try {
      const coords = await getCurrentCoords()
      if (controller.signal.aborted) return
      setNearbyCoords(coords)
      let spots = getRecentSpots(coords)
      if (!spots) {
        const payload = await searchNearbyParlors({
          ...coords,
          radiusMeters: NEARBY_RADIUS_METERS,
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        spots = (payload?.results || []).slice(0, MAX_NEARBY_SPOTS)
        if (spots.length > 0) lastSearch = { ...coords, spots, at: Date.now() }
      }
      setNearbyParlors(spots)
      if (spots.length > 0) {
        loadedRef.current = true
      } else {
        setNearbyError(
          'No parlors found within 2 miles. Search for yours by name.'
        )
      }
    } catch (err) {
      if (controller.signal.aborted) return
      setNearbyParlors([])
      setNearbyError(err.message || 'Could not load nearby parlors.')
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
        setLoadingNearby(false)
      }
    }
  }, [])

  useEffect(() => () => controllerRef.current?.abort(), [])

  return {
    nearbyParlors,
    nearbyCoords,
    loadingNearby,
    nearbyError,
    loadNearby,
    cancelNearby,
  }
}
