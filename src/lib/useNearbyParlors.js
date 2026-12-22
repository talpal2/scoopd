import { useCallback, useEffect, useRef, useState } from 'react'
import { searchNearbyParlors } from './parlorSearch'

const NEARBY_RADIUS_METERS = 3219
const MAX_NEARBY_SPOTS = 12

function getCurrentCoords() {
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
            'We can’t see your location. Turn it on, or type the parlor’s name and address below.'
          )
        ),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    )
  })
}

/**
 * Finds parlors around the user's current position. Results are kept for as
 * long as the modal is open, so reopening the list doesn't search again.
 */
export function useNearbyParlors() {
  const [nearbyParlors, setNearbyParlors] = useState([])
  const [loadingNearby, setLoadingNearby] = useState(false)
  const [nearbyError, setNearbyError] = useState('')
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
      const payload = await searchNearbyParlors({
        ...coords,
        radiusMeters: NEARBY_RADIUS_METERS,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      const spots = Array.isArray(payload?.results) ? payload.results : []
      setNearbyParlors(spots.slice(0, MAX_NEARBY_SPOTS))
      if (spots.length > 0) {
        loadedRef.current = true
      } else {
        setNearbyError(
          'No parlors found within 2 miles. Add yours with its name and address.'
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

  return { nearbyParlors, loadingNearby, nearbyError, loadNearby, cancelNearby }
}
