import { supabase } from './supabase'

// Where the person is right now. The exact position is kept only until the app is
// closed. The rough area, to about a mile, is saved on the device until log out.
// Neither is ever saved to the database.

const REMEMBER_MS = 1000 * 60 * 20
const AREA_KEY = 'scoopd_last_area'

let lastKnown = null
let locating = null

/** Call this whenever the phone reports a position, so nobody is asked twice. */
export function rememberMyLocation({ lat, lng }) {
  lastKnown = { coords: { lat, lng }, at: Date.now() }
  try {
    const area = { lat: Number(lat.toFixed(2)), lng: Number(lng.toFixed(2)) }
    localStorage.setItem(AREA_KEY, JSON.stringify(area))
  } catch {
    // Storage is off: the next visit just starts without an area
  }
}

/** For when someone logs out. */
export function forgetMyLocation() {
  lastKnown = null
  try {
    localStorage.removeItem(AREA_KEY)
  } catch {
    // Storage is off, so nothing was saved
  }
}

/** The area this device was in last, as { lat, lng, isRough }, or null. */
export function getLastArea() {
  try {
    const area = JSON.parse(localStorage.getItem(AREA_KEY))
    return area && { ...area, isRough: true }
  } catch {
    return null
  }
}

/** Where someone's newest scoop at a shop was, for when location was never shared. */
export async function getLastScoopArea(userId) {
  const { data } = await supabase
    .from('check_ins')
    .select('created_at, flavors!inner(makers!inner(lat, lng, address))')
    .eq('user_id', userId)
    .not('is_at_home', 'is', true)
    // One added later says nothing about where they are now
    .is('had_on', null)
    .not('flavors.makers.lat', 'is', null)
    .not('flavors.makers.address', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1)
  const shop = data?.[0]?.flavors.makers
  return shop ? { lat: Number(shop.lat), lng: Number(shop.lng), isRough: true } : null
}

/** The current position. The phone may ask for permission first. */
export function getCurrentCoords() {
  // Several parts of a screen can need it at once; one question is enough
  locating ||= locate().finally(() => {
    locating = null
  })
  return locating
}

function locate() {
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
            'We can’t see your location. Turn it on, or search for the shop by name.'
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
