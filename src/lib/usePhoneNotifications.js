import { useCallback, useEffect, useState } from 'react'
import {
  getPhoneNotificationStatus,
  refreshPhoneNotifications,
  turnOffPhoneNotifications,
  turnOnPhoneNotifications,
} from './phoneNotifications'

/** This device's phone notifications, shared by the bell and the settings gear. */
export function usePhoneNotifications(userId) {
  // '' until known
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!userId) return
    let active = true

    async function check() {
      const next = await getPhoneNotificationStatus(userId).catch(() => 'unavailable')
      if (active) setStatus(next)
    }
    // Catches a change made in the phone's own settings
    function checkIfVisible() {
      if (document.visibilityState === 'visible') void check()
    }

    void refreshPhoneNotifications(userId).catch(() => {}).then(check)
    document.addEventListener('visibilitychange', checkIfVisible)
    return () => {
      active = false
      setStatus('')
      setError('')
      document.removeEventListener('visibilitychange', checkIfVisible)
    }
  }, [userId])

  const change = useCallback(
    async (action) => {
      setBusy(true)
      setError('')
      try {
        setStatus(await action(userId))
      } catch {
        setError("That didn't work. Please try again.")
      }
      setBusy(false)
    },
    [userId]
  )

  return {
    status,
    busy,
    error,
    turnOn: useCallback(() => change(turnOnPhoneNotifications), [change]),
    turnOff: useCallback(() => change(turnOffPhoneNotifications), [change]),
  }
}
