import { formatDistance } from './distanceUnits'
import { fetchAllRows } from './fetchAll'
import { distanceMeters } from './geoDistance'
import { getIceCreamLabel } from './iceCreamFilter'
import { getSimilarityScore } from './makerMatching'
import { supabase } from './supabase'

// Our own copy of Overture's US ice cream shops, in the `shop_directory` table.
// scripts/shop-list cleans and refreshes it. Outside the US it finds nothing, and
// the map services do the work.

const COUNTRY = 'United States'
const COLUMNS = 'id, name, category, street, city, state, lat, lng'
const METERS_PER_DEGREE = 111000
// The map services shouldn't wait on a slow connection to the database
const TIMEOUT_MS = 4000
// A real match this close means the person didn't misspell anything
const CLOSE_MATCH_METERS = 25 * 1609.344
// "handles" is close enough to "Handel's", but "Handcrafted" isn't
const MIN_MISSPELLING_SCORE = 0.65

/** The rows, or null if the database didn't answer. */
async function getRows(query, signal) {
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const { data, error } = await query.abortSignal(
    signal ? AbortSignal.any([signal, timeout]) : timeout
  )
  if (signal?.aborted) throw new DOMException('Search cancelled', 'AbortError')
  return error ? null : data
}

/** Listed shops around a point, nearest first, or null if there's no answer. */
export async function findListedShops({ lat, lng, radiusMeters, signal }) {
  const latRange = radiusMeters / METERS_PER_DEGREE
  const lngRange = latRange / Math.max(Math.cos((lat * Math.PI) / 180), 0.01)
  const rows = await getRows(
    supabase
      .from('shop_directory')
      .select(COLUMNS)
      .gte('lat', lat - latRange)
      .lte('lat', lat + latRange)
      .gte('lng', lng - lngRange)
      .lte('lng', lng + lngRange),
    signal
  )
  return (
    rows &&
    rows
      .map((row) => {
        const meters = distanceMeters(lat, lng, row.lat, row.lng)
        return {
          id: row.id,
          name: row.name,
          category: getIceCreamLabel({ name: row.name, categories: [row.category] }),
          sourceLabel: 'Shop',
          lat: row.lat,
          lng: row.lng,
          street: row.street,
          city: row.city,
          region: row.state,
          country: COUNTRY,
          address: [row.street, row.city, row.state].join(', '),
          openingHours: '',
          distanceMeters: meters,
          distanceLabel: formatDistance(meters),
        }
      })
      .filter((shop) => shop.distanceMeters <= radiusMeters)
      .sort((a, b) => a.distanceMeters - b.distanceMeters)
  )
}

/**
 * The listings of a chain at or next to the given shops, or without a chain, of any that
 * the monthly update found by itself (scripts/shop-list/find-chains.js). None if the database didn't answer, so shops are never grouped on a guess.
 */
export async function findChainListings(chainId, shops) {
  const AROUND = 0.003 // degrees, about 300 meters
  const SHOPS_PER_REQUEST = 40
  const requests = []
  for (let i = 0; i < shops.length; i += SHOPS_PER_REQUEST) {
    const areas = shops.slice(i, i + SHOPS_PER_REQUEST).map(({ lat, lng }) => {
      const [y, x] = [Number(lat), Number(lng)]
      const width = AROUND / Math.max(Math.cos((y * Math.PI) / 180), 0.01)
      return `and(lat.gte.${y - AROUND},lat.lte.${y + AROUND},lng.gte.${x - width},lng.lte.${x + width})`
    })
    requests.push(
      getRows(
        supabase
          .from('shop_directory')
          .select(`${COLUMNS}, chain`)
          [chainId ? 'eq' : 'like']('chain', chainId || '%|%')
          .or(areas.join(','))
      ).catch(() => null)
    )
  }
  const rows = (await Promise.all(requests)).flatMap((found) => found || [])
  return rows.map((row) => ({ ...row, address: row.street, country: COUNTRY }))
}

/** How many listings a chain has, or 0 if the database didn't answer. */
export async function countChainListings(chainId) {
  const { count, error } = await supabase
    .from('shop_directory')
    .select('id', { count: 'exact', head: true })
    .eq('chain', chainId)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
  return error ? 0 : count || 0
}

/**
 * Every listing of a chain, as { data, error }. Dairy Queen has thousands, so
 * only load this for someone who wants to see the chain's shops.
 */
export async function loadChainListings(chainId) {
  const { data, error } = await fetchAllRows(() =>
    supabase
      .from('shop_directory')
      .select('id, name, street, city, state, lat, lng')
      .eq('chain', chainId)
      .order('id')
  )
  return {
    data: data && data.map((row) => ({ ...row, address: row.street, country: COUNTRY })),
    error,
  }
}

/** Same format as the map's results, so both can go in one list. */
function toPlace(row) {
  return {
    id: row.id,
    name: row.name,
    placeName: row.name,
    categories: [row.category],
    label: [row.name, row.street, row.city, row.state, COUNTRY].join(', '),
    streetAddress: row.street,
    city: row.city,
    state: row.state,
    country: COUNTRY,
    lat: row.lat,
    lng: row.lng,
    isListed: true,
    isExact: row.is_exact,
  }
}

/**
 * Listed shops matching a typed name. When none are close by, likely misspellings
 * are included, with `isExact` false. `near` ({ lat, lng }) puts the closest first.
 */
export async function searchListedShops(text, near, signal) {
  // "Handel's" and "Ben & Jerry's" are listed as "handels" and "ben jerrys"
  const words = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/\bicecream\b/g, 'ice cream')
    .split(/[^a-z0-9]+/)
    .filter((word) => word && word !== 'and' && word !== 'n')
  if (words.length === 0) return []
  const rows = await getRows(
    supabase.rpc('search_shop_directory', {
      query: words.join(' '),
      near_lat: near?.lat ?? null,
      near_lng: near?.lng ?? null,
    }),
    signal
  )
  const hasCloseMatch = (rows || []).some(
    (row) =>
      near &&
      row.is_exact &&
      distanceMeters(near.lat, near.lng, row.lat, row.lng) <= CLOSE_MATCH_METERS
  )
  return (rows || [])
    .filter(
      (row) =>
        row.is_exact ||
        (!hasCloseMatch &&
          getSimilarityScore(
            words.join(' '),
            `${row.name} ${row.city}`.replace(/['’]/g, '')
          ) >= MIN_MISSPELLING_SCORE)
    )
    .map(toPlace)
}
