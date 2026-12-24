// Where the person is right now. Kept only until the app is closed, never saved
// or sent to the database.

const REMEMBER_MS = 1000 * 60 * 20

let lastKnown = null

/** Call this whenever the phone reports a position, so nobody is asked twice. */
export function rememberMyLocation({ lat, lng }) {
  lastKnown = { coords: { lat, lng }, at: Date.now() }
}

/** The current position. The phone may ask for permission first. */
export function getCurrentCoords() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Location is not supported by your browser.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude }
        rememberMyLocation(coords)
        resolve(coords)
      },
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
 * The current position, or null when finding out would make the phone ask for
 * permission.
 */
export async function getCoordsWithoutAsking() {
  if (lastKnown && Date.now() - lastKnown.at < REMEMBER_MS) return lastKnown.coords
  try {
    const permission = await navigator.permissions.query({ name: 'geolocation' })
    return permission.state === 'granted' ? await getCurrentCoords() : null
  } catch {
    return null
  }
}
