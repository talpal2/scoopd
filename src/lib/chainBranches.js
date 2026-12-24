import { PACKAGED_BRAND_CATALOG } from '../constants/iceCreamBrands'
import { normalizeBrandKey } from './brandMatching'
import { distanceMeters } from './geoDistance'
import { couldSellIceCream } from './iceCreamFilter'
import {
  getMakerRollupIds,
  getSimilarityScore,
  isLikelySameShop,
} from './makerMatching'
import { formatDistance, geocodeLocationQuery } from './parlorSearch'

const METERS_PER_MILE = 1609.344
// Closer than this, the person is likely at the shop they picked
const AT_SHOP_METERS = METERS_PER_MILE
// Another branch further than this isn't where the person is either
const BRANCH_RANGE_METERS = 25 * METERS_PER_MILE

/** Same name, allowing extras like "Ice Cream" that the map adds or leaves out. */
function hasChainName(a, b) {
  if (normalizeBrandKey(a) === normalizeBrandKey(b)) return true
  // Both ways, so "Ben" isn't taken for "Ben & Jerry's"
  return getSimilarityScore(a, b) === 1 && getSimilarityScore(b, a) === 1
}

function metersFrom(here, place) {
  if (place.lat == null || place.lng == null) return null
  return distanceMeters(here.lat, here.lng, Number(place.lat), Number(place.lng))
}

function getSavedBranches(maker, makers) {
  const familyIds = getMakerRollupIds(maker, makers)
  return makers.filter(
    (m) =>
      m.id !== maker.id &&
      m.type !== 'packaged_brand' &&
      m.address &&
      (familyIds.includes(m.id) || hasChainName(m.name, maker.name))
  )
}

/** True if this shop is known to have others with the same name. */
export function isChain(maker, makers) {
  return (
    getSavedBranches(maker, makers).length > 0 ||
    PACKAGED_BRAND_CATALOG.some(
      (brand) => normalizeBrandKey(brand.name) === normalizeBrandKey(maker.name)
    )
  )
}

/** Branches on the map that nobody has saved yet. A lookup by name is one credit. */
async function findBranchesOnMap(maker, here, signal) {
  const places = (await geocodeLocationQuery(maker.name, signal, here)) || []
  return places
    .filter(
      (place) =>
        place.placeName &&
        place.streetAddress &&
        hasChainName(place.placeName, maker.name) &&
        couldSellIceCream({ name: place.placeName, categories: place.categories })
    )
    .map((place) => ({
      id: place.id,
      name: place.placeName,
      street: place.streetAddress,
      address: place.streetAddress,
      city: place.city,
      country: place.country,
      lat: place.lat,
      lng: place.lng,
    }))
    .filter((spot) => !isLikelySameShop(spot, maker))
}

/**
 * When the picked shop is far from `here` and another branch of it is much
 * closer: { branch, isSaved, branchMeters, pickedMeters }. Otherwise null, so
 * logging a scoop later from home doesn't warn unless it could be a mix-up.
 */
export async function findCloserBranch({ maker, makers, here, signal }) {
  const pickedMeters = metersFrom(here, maker)
  if (pickedMeters === null || pickedMeters <= AT_SHOP_METERS) return null

  const findClosest = (branches, isSaved) =>
    branches
      .map((branch) => ({
        branch,
        isSaved,
        pickedMeters,
        branchMeters: metersFrom(here, branch),
      }))
      .filter(
        ({ branchMeters }) =>
          branchMeters !== null &&
          branchMeters <= BRANCH_RANGE_METERS &&
          branchMeters <= pickedMeters / 2
      )
      .sort((a, b) => a.branchMeters - b.branchMeters)[0] || null

  const saved = findClosest(getSavedBranches(maker, makers), true)
  if (saved && saved.branchMeters <= AT_SHOP_METERS) return saved

  const onMap = findClosest(await findBranchesOnMap(maker, here, signal), false)
  if (!saved || !onMap) return saved || onMap
  return onMap.branchMeters < saved.branchMeters ? onMap : saved
}

/** "0.4 mi", or "2,451 mi" without the decimals nobody needs. */
export function formatBranchDistance(meters) {
  const miles = meters / METERS_PER_MILE
  return miles < 10
    ? formatDistance(meters)
    : `${Math.round(miles).toLocaleString('en-US')} mi`
}
