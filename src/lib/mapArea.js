import { formatDistance } from './distanceUnits'
import { distanceMeters } from './geoDistance'

// "Search this area" on the map in the Shops tab: which part of the map it covers, and
// which shops to show for it.

/** 5 miles from the middle of the map, so about 10 miles across. */
export const MAX_MAP_AREA_METERS = 8047

/** -180 to 180, however many times someone has scrolled around the world. */
function wrapLng(lng) {
  return ((((lng + 180) % 360) + 360) % 360) - 180
}

/**
 * What the map is showing, from its edges in degrees: the middle (`lat`, `lng`), how far
 * the edges are from it (`latRange`, `lngRange`), and `radiusMeters`, which reaches the
 * corners. Past the limit, `zoomSteps` is how many times to zoom in to get under it.
 */
export function getMapArea({ north, south, east, west }) {
  const lat = (north + south) / 2
  const latRange = (north - south) / 2
  const lngRange = (east - west) / 2
  const metersPerDegree = distanceMeters(0, 0, 1, 0)
  const halfHeight = latRange * metersPerDegree
  const halfWidth = lngRange * metersPerDegree * Math.cos((lat * Math.PI) / 180)
  const widest = Math.max(halfHeight, halfWidth)
  return {
    lat,
    lng: wrapLng((east + west) / 2),
    latRange,
    lngRange,
    radiusMeters: Math.min(Math.hypot(halfHeight, halfWidth), MAX_MAP_AREA_METERS),
    zoomSteps: Math.max(0, Math.ceil(Math.log2(widest / MAX_MAP_AREA_METERS))),
  }
}

/** Only the shops inside the part of the map that was searched. */
export function keepInMapArea(shops, area) {
  return shops.filter(
    (shop) =>
      Math.abs(shop.lat - area.lat) <= area.latRange &&
      Math.abs(wrapLng(shop.lng - area.lng)) <= area.lngRange
  )
}

/** The same shops with their distance from `place` instead, nearest first. */
export function measureShopsFrom(shops, place) {
  return shops
    .map((shop) => {
      const meters = distanceMeters(place.lat, place.lng, shop.lat, shop.lng)
      return { ...shop, distanceMeters: meters, distanceLabel: formatDistance(meters) }
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
}
