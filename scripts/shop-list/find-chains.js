import { distanceMeters } from '../../src/lib/geoDistance.js'
import { getPossibleChain, toPlainText } from '../../src/lib/shopChains.js'
import { NOT_CHAINS } from './corrections.js'

// Finds chains nobody has added to src/constants/shopChains.js, by fixed rules and
// without anyone checking. So they are strict: missing a chain is fine, a wrong group isn't.

const MIN_SHOPS = 3
// Nearly everything on the website has to carry the name. A website that shops with
// other names use too is a delivery service, a mall or a supplier.
const MIN_SHARE = 0.9
// "Lick" says something in "ilikelick.com", but "Jo" fits into any website
const MIN_NAME_LETTERS = 4
// When other shops use the name too, Overture often lists the wrong one's website: five
// "Scoops" in four states had the website of the one in Kenosha. Then only shops with
// another one of the chain this close by count.
const SHARED_NAME_SHARE = 0.1
const NEIGHBOR_METERS = 160000

// The words that say what a shop sells, not which one it is
const KIND_REGEX =
  /\b(ice ?creams?|gelato|creamery|frozen|custards?|yogurts?|froyo|italian ices?|shaved? ices?|shops?|shoppe|parlou?r|homemade|the|and|of)\b/g
const ENDING_REGEX =
  /[\s,-]+(homemade |premium )?(ice creams?|frozen (custard|yogurt)|gelato|italian ices?|shaved? ice)( (shop|shoppe|parlou?r|bar))?$/i

/** "Abbott's Frozen Custard" is "abbotts", and "The Creamery" is nothing. */
function toKey(name) {
  return toPlainText(name).replace(KIND_REGEX, ' ').replace(/\s+/g, ' ').trim()
}

/** "https://www.abbottscustard.com/locations" is "abbottscustard.com". */
function getSite(url) {
  try {
    const address = String(url || '').trim()
    const { hostname } = new URL(address.includes('://') ? address : `https://${address}`)
    return hostname.split('.').slice(-2).join('.')
  } catch {
    return ''
  }
}

const startsWith = (key, start) => key === start || key.startsWith(`${start} `)

/** The one there is most of, or the shortest of those. */
function getMostCommon(values) {
  const counts = new Map()
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1)
  return [...counts].sort(
    (a, b) => b[1] - a[1] || a[0].length - b[0].length || (a[0] < b[0] ? -1 : 1)
  )[0][0]
}

/** What the app calls the chain: "Abbott's", but "Newport Creamery" and "Yogurt Beach". */
function toChainName(name) {
  const short = name.replace(ENDING_REGEX, '')
  const isWhole = !/( and|&|,)$/i.test(short) && (/['’]s$/.test(short) || short.includes(' '))
  return isWhole ? short : name
}

/**
 * The chain of each shop that is in one, by the shop's id. A chain has at least three
 * shops at different addresses, with the same name and the same website, which has that
 * name in it and hardly any other shops. The value has everything the app needs:
 * "abbottscustard.com|Abbott's".
 */
export function findChains(shops, rawPlaces) {
  const places = new Map(rawPlaces.map((place) => [place.id, place]))
  const getSites = (place) => new Set((place?.websites || []).map(getSite).filter(Boolean))
  const keysOnSite = new Map()
  // Only places with a website: without one, nothing says it's another shop with that name
  const placesWithKey = new Map()
  for (const place of rawPlaces) {
    const placeKey = toKey(place.name)
    if (getSites(place).size > 0) {
      placesWithKey.set(placeKey, (placesWithKey.get(placeKey) || 0) + 1)
    }
    for (const site of getSites(place)) {
      keysOnSite.set(site, [...(keysOnSite.get(site) || []), placeKey])
    }
  }
  const shopsOnSite = new Map()
  for (const shop of shops) {
    // One of our checked chains, under an address we don't know: leave it alone
    if (shop.chain || getPossibleChain(shop.name)) continue
    for (const site of getSites(places.get(shop.id))) {
      shopsOnSite.set(site, [...(shopsOnSite.get(site) || []), shop])
    }
  }

  const chains = new Map()
  const unsure = new Set()
  for (const [site, found] of shopsOnSite) {
    if (found.length < MIN_SHOPS) continue
    const key = getMostCommon(found.map((shop) => toKey(shop.name)))
    const letters = key.replace(/ /g, '')
    const siteName = site.split('.')[0].replace(/-/g, '')
    if (letters.length < MIN_NAME_LETTERS || !siteName.includes(letters)) continue
    if (NOT_CHAINS.some((not) => not === site || ` ${key} `.includes(` ${not} `))) continue

    const keys = keysOnSite.get(site)
    if (keys.filter((other) => startsWith(other, key)).length < keys.length * MIN_SHARE) continue
    let members = found.filter((shop) => startsWith(toKey(shop.name), key))
    const sameName = keys.filter((other) => other === key).length
    if (placesWithKey.get(key) - sameName >= sameName * SHARED_NAME_SHARE) {
      members = members.filter((shop) =>
        members.some(
          (other) =>
            other !== shop &&
            distanceMeters(shop.lat, shop.lng, other.lat, other.lng) < NEIGHBOR_METERS
        )
      )
    }
    const addresses = new Set(members.map((shop) => toPlainText(`${shop.street} ${shop.city}`)))
    if (addresses.size < MIN_SHOPS) continue

    const name = toChainName(getMostCommon(members.map((shop) => shop.name))).replaceAll('|', ' ')
    for (const shop of members) {
      if (chains.has(shop.id)) unsure.add(shop.id)
      chains.set(shop.id, `${site}|${name}`)
    }
  }
  for (const id of unsure) chains.delete(id)
  return chains
}
