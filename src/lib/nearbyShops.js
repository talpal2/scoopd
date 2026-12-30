import { formatDistance } from './distanceUnits'
import { distanceMeters, searchNearbyParlors } from './parlorSearch'
import { getIceCreamLabel } from './iceCreamFilter'
import { isLikelySameShop } from './makerMatching'
import { supabase } from './supabase'

const METERS_PER_DEGREE = 111000
// The map's shops shouldn't wait on a slow connection to the database
const LOGGED_PARLORS_TIMEOUT_MS = 4000

/** Everyone who has had a scoop at a shop, not at home, each counted once. */
function getScooperIds(maker) {
  const ids = maker.flavors.flatMap((flavor) =>
    flavor.check_ins
      .filter((checkIn) => !checkIn.is_at_home)
      .map((checkIn) => checkIn.user_id)
  )
  return [...new Set(ids)]
}

function toSpot(maker, origin) {
  const meters = distanceMeters(origin.lat, origin.lng, maker.lat, maker.lng)
  return {
    // The saved parlor's own id, so logging from here uses that same parlor
    id: maker.id,
    makerId: maker.id,
    name: maker.name,
    category: getIceCreamLabel({ name: maker.name }),
    sourceLabel: 'Shop',
    lat: maker.lat,
    lng: maker.lng,
    street: maker.address || '',
    city: maker.city || '',
    region: '',
    country: maker.country || '',
    address: [maker.address, maker.city].filter(Boolean).join(', '),
    openingHours: '',
    scooperIds: getScooperIds(maker),
    distanceMeters: meters,
    distanceLabel: formatDistance(meters),
  }
}

/** Parlors within `radiusMeters` that at least one member has logged a scoop at. */
async function loadLoggedParlors({ lat, lng, radiusMeters, signal }) {
  const latRange = radiusMeters / METERS_PER_DEGREE
  const lngRange = latRange / Math.max(Math.cos((lat * Math.PI) / 180), 0.01)
  let query = supabase
    .from('makers')
    .select(
      'id, name, address, city, country, lat, lng, flavors!inner(id, check_ins!inner(user_id, is_at_home))'
    )
    .neq('type', 'packaged_brand')
    .not('address', 'is', null)
    .gte('lat', lat - latRange)
    .lte('lat', lat + latRange)
    .gte('lng', lng - lngRange)
    .lte('lng', lng + lngRange)
  if (signal) query = query.abortSignal(signal)

  const { data } = await query
  return (data || [])
    .map((maker) => toSpot(maker, { lat, lng }))
    .filter((spot) => spot.distanceMeters <= radiusMeters)
}

function isSameShop(a, b) {
  const [first, second] = [a, b].map((spot) => ({ ...spot, address: spot.street }))
  return isLikelySameShop(first, second)
}

/** One list, nearest first, with each shop once. Logged shops keep their saved entry. */
function joinShops(mapShops, loggedShops) {
  const shops = []
  for (const logged of loggedShops) {
    const repeat = shops.find((shop) => isSameShop(shop, logged))
    if (repeat) {
      repeat.scooperIds = [...new Set([...repeat.scooperIds, ...logged.scooperIds])]
      continue
    }
    const onMap = mapShops.find((shop) => isSameShop(shop, logged))
    shops.push(
      onMap
        ? {
            ...logged,
            category: onMap.category,
            openingHours: onMap.openingHours,
            // Saved shops have no state, which directions need to find the right town
            region: onMap.region,
          }
        : logged
    )
  }
  const notLogged = mapShops.filter(
    (shop) => !shops.some((logged) => isSameShop(logged, shop))
  )
  return [...shops, ...notLogged]
    .map(({ scooperIds = [], ...shop }) => ({
      ...shop,
      scooperCount: scooperIds.length,
    }))
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
}

/**
 * Ice cream shops around a point, nearest first: our US list and the ones on the
 * map, plus any a member has logged. The map can miss a place, or know it as something else,
 * like Lana's in Oakland, which it files under burgers. `scooperCount` is how
 * many members have logged a scoop there. `onFirstShops` gets what we know
 * ourselves right away, while the maps are still being asked.
 */
export async function findNearbyShops({ onFirstShops, ...search }) {
  let finished = false
  // Without these the map's shops are still worth showing
  const loadingLogged = Promise.race([
    loadLoggedParlors(search).catch(() => []),
    new Promise((resolve) => {
      setTimeout(() => resolve([]), LOGGED_PARLORS_TIMEOUT_MS)
    }),
  ])
  const showFirst = async (listedShops) => {
    const loggedShops = await loadingLogged
    if (!finished && !search.signal?.aborted) {
      onFirstShops(joinShops(listedShops, loggedShops))
    }
  }
  try {
    const [{ results: mapShops }, loggedShops] = await Promise.all([
      searchNearbyParlors({ ...search, onListed: onFirstShops && showFirst }),
      loadingLogged,
    ])
    return joinShops(mapShops, loggedShops)
  } finally {
    finished = true
  }
}
