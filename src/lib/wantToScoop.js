import { HOMEMADE_MAKER_NAME } from './checkInPlace'
import { getFlavorSummary, splitComboName } from './flavorBreakdown'
import { isLikelySameShop } from './makerMatching'

// The rules of the "Want to Scoop" list. Each row of `want_to_scoop` is a shop, or one
// flavor at a shop (`flavor_name`). The shop's details are kept on the row, so saving a
// shop nobody has logged never adds it to `makers`, which everyone shares.

/** The same flavor however it was typed: "Cookies & Cream" and "cookies and cream". */
function getFlavorKey(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export const isSameFlavor = (a, b) => getFlavorKey(a) === getFlavorKey(b)

/** A row's shop in the same shape as `makers`. `id` is empty if nobody had logged there. */
export function getWantedShop(want) {
  return {
    id: want.maker_id || null,
    name: want.shop_name,
    type: want.shop_type,
    address: want.address || '',
    street: want.address || '',
    city: want.city || '',
    region: want.region || '',
    country: want.country || '',
    lat: want.lat,
    lng: want.lng,
  }
}

/** The shop of a scoop, or null when there's nowhere to go for it, like Homemade. */
export function getScoopShop(checkIn) {
  const maker = checkIn?.flavors?.makers
  if (!maker?.name) return null
  if (maker.name.trim().toLowerCase() === HOMEMADE_MAKER_NAME.toLowerCase()) return null
  return maker
}

/** A row to save. `shop` is a maker, or a place from the map or our US list without an `id`. */
export function buildWant(shop, flavorName = null, fromUserId = null) {
  const isBrand = shop.type === 'packaged_brand'
  return {
    maker_id: shop.id || null,
    shop_name: shop.name.trim(),
    shop_type: shop.type || 'parlor',
    address: (!isBrand && (shop.address || shop.street)) || null,
    city: (!isBrand && shop.city) || null,
    region: (!isBrand && (shop.region || shop.state)) || null,
    country: (!isBrand && shop.country) || null,
    lat: isBrand ? null : (shop.lat ?? null),
    lng: isBrand ? null : (shop.lng ?? null),
    flavor_name: flavorName?.trim() || null,
    from_user_id: fromUserId,
  }
}

function isAtShop(want, shop) {
  // A brand has no place, so only its name counts
  const place =
    shop.type === 'packaged_brand'
      ? { id: shop.id, name: shop.name }
      : { ...shop, address: shop.address || shop.street }
  return isLikelySameShop(getWantedShop(want), place)
}

/** Everything on the list for one shop. */
export function getWantsAtShop(wants, shop) {
  return shop?.name ? wants.filter((want) => isAtShop(want, shop)) : []
}

/** The row for a flavor at a shop, or for the shop itself without a flavor. */
export function findWant(wants, shop, flavorName = null) {
  return getWantsAtShop(wants, shop).find((want) =>
    flavorName
      ? want.flavor_name && isSameFlavor(want.flavor_name, flavorName)
      : !want.flavor_name
  )
}

/**
 * What a logged scoop takes off the list: its flavors at that shop, and the shop itself
 * when they were there (`visitedShop`), not when they had it at home.
 */
export function getScoopedWants(wants, { shop, flavorNames, visitedShop }) {
  // A combo counts as each of its flavors, and as the combo itself
  const names = flavorNames.flatMap((name) => [name, ...splitComboName(name)])
  if (flavorNames.length > 1) names.push(flavorNames.join(' + '))
  return getWantsAtShop(wants, shop).filter((want) =>
    want.flavor_name
      ? names.some((name) => isSameFlavor(want.flavor_name, name))
      : visitedShop || want.shop_type === 'packaged_brand'
  )
}

/**
 * What an edited scoop has that it didn't before, for `getScoopedWants`. Fixing a typo in
 * an old scoop shouldn't take off a shop they want to go back to.
 */
export function getNewInEdit(before, { shop, flavorNames, visitedShop }) {
  const { flavors, title } = getFlavorSummary(before)
  const sameShop = before?.flavors?.makers?.id === shop.id
  const hadNames = [title, ...flavors.map((flavor) => flavor.name)]
  return {
    shop,
    visitedShop: visitedShop && !sameShop,
    flavorNames: sameShop
      ? flavorNames.filter((name) => !hadNames.some((had) => isSameFlavor(had, name)))
      : flavorNames,
  }
}

/** "Honey Lavender at The Imaginary Scoop", or just the shop. */
export function describeWant(want) {
  return want.flavor_name ? `${want.flavor_name} at ${want.shop_name}` : want.shop_name
}

/** Things just added at one shop: "2 flavors at Salt & Straw", or "Salt & Straw and 2 flavors". */
export function describeWants(wants) {
  if (wants.length === 1) return describeWant(wants[0])
  const flavors = wants.filter((want) => want.flavor_name)
  const shopName = wants[0].shop_name
  if (flavors.length === wants.length) return `${flavors.length} flavors at ${shopName}`
  return `${shopName} and ${flavors.length === 1 ? flavors[0].flavor_name : `${flavors.length} flavors`}`
}
