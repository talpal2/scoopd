// Miles and feet in the places that use them, kilometers and meters elsewhere.
// Goes by the phone's time zone, which follows the person when they travel and
// doesn't need permission like their exact location does.

const MILES = {
  name: 'mi',
  meters: 1609.344,
  smallName: 'ft',
  smallMeters: 0.3048,
  radiusOptions: [
    { label: '1 mi', meters: 1609 },
    { label: '2 mi', meters: 3219 },
  ],
  widestRadius: '2 miles',
}

// The Shops tab never looks further than 2 miles, so 3 km is the widest round number
const KILOMETERS = {
  name: 'km',
  meters: 1000,
  smallName: 'm',
  smallMeters: 1,
  radiusOptions: [
    { label: '1.5 km', meters: 1500 },
    { label: '3 km', meters: 3000 },
  ],
  widestRadius: '3 kilometers',
}

const US_TIME_ZONES = new Set([
  'America/New_York',
  'America/Detroit',
  'America/Indianapolis',
  'America/Fort_Wayne',
  'America/Louisville',
  'America/Chicago',
  'America/Menominee',
  'America/Denver',
  'America/Boise',
  'America/Phoenix',
  'America/Los_Angeles',
  'America/Anchorage',
  'America/Juneau',
  'America/Sitka',
  'America/Metlakatla',
  'America/Yakutat',
  'America/Nome',
  'America/Adak',
  'Pacific/Honolulu',
])
const US_TIME_ZONE_GROUPS = /^(US|America\/(Indiana|Kentucky|North_Dakota))\//
const UK_TIME_ZONES = new Set([
  'Europe/London',
  'Europe/Belfast',
  'Europe/Jersey',
  'Europe/Guernsey',
  'Europe/Isle_of_Man',
  'GB',
])

function getTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

export function isInUS() {
  const timeZone = getTimeZone()
  if (!timeZone || timeZone === 'UTC') return navigator.language === 'en-US'
  return US_TIME_ZONES.has(timeZone) || US_TIME_ZONE_GROUPS.test(timeZone)
}

function usesMiles() {
  return isInUS() || UK_TIME_ZONES.has(getTimeZone())
}

export function getDistanceUnits() {
  return usesMiles() ? MILES : KILOMETERS
}

/**
 * "160 ft" or "50 m" up close, "0.4 mi" or "0.6 km" from a tenth on, and whole
 * numbers from 100, like "2,379 mi".
 */
export function formatDistance(meters) {
  if (typeof meters !== 'number' || Number.isNaN(meters)) return ''
  const units = getDistanceUnits()
  const distance = meters / units.meters
  if (distance < 0.1) {
    // To the nearest 10, since a phone's location isn't more exact than that
    const small = Math.max(10, Math.round(meters / units.smallMeters / 10) * 10)
    return `${small} ${units.smallName}`
  }
  const rounded =
    distance < 99.95
      ? distance.toFixed(1)
      : Math.round(distance).toLocaleString('en-US')
  return `${rounded} ${units.name}`
}
