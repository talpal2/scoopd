import { useEffect, useState } from 'react'
import { getCoordsWithoutAsking, getLastArea, getLastScoopArea } from './myLocation'

/**
 * Roughly where the person is, as { lat, lng }, or null: their position if already
 * shared, else where they were last or had their newest scoop. Never makes the phone
 * ask for location. A new `refreshKey` looks again.
 */
export function useMyArea(userId, refreshKey) {
  const [here, setHere] = useState(getLastArea)
  useEffect(() => {
    let active = true
    getCoordsWithoutAsking().then(async (coords) => {
      const area = coords || getLastArea() || (await getLastScoopArea(userId))
      if (active && area) setHere(area)
    })
    return () => {
      active = false
    }
  }, [userId, refreshKey])
  return here
}
