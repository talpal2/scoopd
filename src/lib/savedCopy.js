// Remembers what a screen showed last, so it can appear at once while the
// newest version loads behind it. Always load the real thing as well: a saved
// copy is only something to look at in the meantime.

// Raise this when the shape of anything saved changes, so old copies are ignored.
const STORAGE_PREFIX = 'scoopd_saved_v1_'
const MAX_CHARACTERS = 400_000

const storageKey = (userId, name) => `${STORAGE_PREFIX}${userId}_${name}`

/** A copy kept on the device, for the next time the app opens. Null if there is none. */
export function readSavedCopy(userId, name) {
  if (!userId) return null
  try {
    return JSON.parse(window.localStorage.getItem(storageKey(userId, name)))
  } catch {
    return null
  }
}

export function writeSavedCopy(userId, name, value) {
  if (!userId) return
  try {
    const text = JSON.stringify(value)
    if (text.length > MAX_CHARACTERS) window.localStorage.removeItem(storageKey(userId, name))
    else window.localStorage.setItem(storageKey(userId, name), text)
  } catch {
    // Storage is full or off: the app just loads as usual next time
  }
}

// Profiles opened since the app was opened, by member id
const profiles = new Map()

export const readOpenedProfile = (userId) => profiles.get(userId) || null
export const rememberOpenedProfile = (userId, value) => profiles.set(userId, value)

/** Forgets everything, for when someone logs out. */
export function clearSavedCopies() {
  profiles.clear()
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(STORAGE_PREFIX)) window.localStorage.removeItem(key)
    }
  } catch {
    // Storage is off, so nothing was saved
  }
}
