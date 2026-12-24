import { useCallback, useEffect, useRef, useState } from 'react'
import { getCurrentCoords } from './myLocation'
import { getDistanceUnits } from './distanceUnits'
import { findNearbyShops } from './nearbyShops'

const MAX_NEARBY_SPOTS = 12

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
      const found = await findNearbyShops({
        ...coords,
        radiusMeters: getDistanceUnits().radiusOptions[1].meters,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      const spots = found.slice(0, MAX_NEARBY_SPOTS)
      setNearbyParlors(spots)
      if (spots.length > 0) {
        loadedRef.current = true
      } else {
        setNearbyError(
          `No parlors found within ${getDistanceUnits().widestRadius}. Search for yours by name.`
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
