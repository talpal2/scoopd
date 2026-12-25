import { useCallback, useEffect, useState } from 'react'
import {
  getPhoneNotificationStatus,
  refreshPhoneNotifications,
  rememberAsked,
  turnOffPhoneNotifications,
  turnOnPhoneNotifications,
  wasAsked,
} from './phoneNotifications'

/** This device's phone notifications, shared by the bell and the settings gear. */
export function usePhoneNotifications(userId) {
  // '' until known
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Whether to ask with NotificationPrompt: once per device, until they answer
  const [shouldAsk, setShouldAsk] = useState(false)

  useEffect(() => {
    if (!userId) return
    let active = true

    async function check() {
      const next = await getPhoneNotificationStatus(userId).catch(() => 'unavailable')
      if (!active) return
      setStatus(next)
      setShouldAsk(next === 'off' && !wasAsked(userId))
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
      setShouldAsk(false)
      setError('')
      document.removeEventListener('visibilitychange', checkIfVisible)
    }
  }, [userId])

  const stopAsking = useCallback(() => {
    rememberAsked(userId)
    setShouldAsk(false)
  }, [userId])

  const change = useCallback(
    async (action) => {
      setBusy(true)
      setError('')
      try {
        setStatus(await action(userId))
        stopAsking()
      } catch {
        setError("That didn't work. Please try again.")
      }
      setBusy(false)
    },
    [userId, stopAsking]
  )

  return {
    status,
    busy,
    error,
    shouldAsk,
    stopAsking,
    turnOn: useCallback(() => change(turnOnPhoneNotifications), [change]),
    turnOff: useCallback(() => change(turnOffPhoneNotifications), [change]),
  }
}
