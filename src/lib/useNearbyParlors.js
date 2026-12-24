import { useCallback, useEffect, useRef, useState } from 'react'
import { getCoordsWithoutAsking, getCurrentCoords } from './myLocation'
import { getDistanceUnits } from './distanceUnits'
import { findNearbyShops } from './nearbyShops'

const MAX_NEARBY_SPOTS = 12
// With fewer than this, a search the person asks for looks further
const ENOUGH_QUIET_SPOTS = 3

/**
 * Finds parlors around the user's current position. Results are kept
 * while the modal is open, so reopening the list doesn't search again.
 * `loadNearbyQuietly` is for opening the form: it never makes the phone ask for
 * location and doesn't report problems.
 */
export function useNearbyParlors() {
  const [nearbyParlors, setNearbyParlors] = useState([])
  const [loadingNearby, setLoadingNearby] = useState(false)
  const [nearbyError, setNearbyError] = useState('')
  const [nearbyCoords, setNearbyCoords] = useState(null)
  const controllerRef = useRef(null)
  const loadedRef = useRef(false)
  const quietRef = useRef(false)

  const cancelNearby = useCallback(() => {
    controllerRef.current?.abort()
    controllerRef.current = null
    setLoadingNearby(false)
    setNearbyError('')
  }, [])

  const load = useCallback(async (quiet) => {
    if (loadedRef.current) return
    if (controllerRef.current) {
      if (quiet || !quietRef.current) return
      // The person asked, so the quiet search makes way for the full one
      controllerRef.current.abort()
    }
    quietRef.current = quiet
    const controller = new AbortController()
    controllerRef.current = controller
    setNearbyError('')
    if (!quiet) setLoadingNearby(true)

    try {
      const coords = await (quiet ? getCoordsWithoutAsking() : getCurrentCoords())
      if (controller.signal.aborted || !coords) return
      setLoadingNearby(true)
      setNearbyCoords(coords)
      const found = await findNearbyShops({
        ...coords,
        radiusMeters: getDistanceUnits().radiusOptions[1].meters,
        skipOverture: quiet,
        onFirstShops: (first) => setNearbyParlors(first.slice(0, MAX_NEARBY_SPOTS)),
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      const spots = found.slice(0, MAX_NEARBY_SPOTS)
      setNearbyParlors(spots)
      if (spots.length >= (quiet ? ENOUGH_QUIET_SPOTS : 1)) {
        loadedRef.current = true
      } else if (!quiet) {
        setNearbyError(
          `No shops found within ${getDistanceUnits().widestRadius}. Search for yours by name.`
        )
      }
    } catch (err) {
      if (controller.signal.aborted || quiet) return
      setNearbyParlors([])
      setNearbyError(err.message || 'Could not load nearby shops.')
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null
        setLoadingNearby(false)
      }
    }
  }, [])

  const loadNearby = useCallback(() => load(false), [load])
  const loadNearbyQuietly = useCallback(() => load(true), [load])

  useEffect(
    () => () => {
      controllerRef.current?.abort()
      controllerRef.current = null
    },
    []
  )

  return {
    nearbyParlors,
    nearbyCoords,
    loadingNearby,
    nearbyError,
    loadNearby,
    loadNearbyQuietly,
    cancelNearby,
  }
}
