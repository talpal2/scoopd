import { isIceCreamShop } from '../../src/lib/iceCreamFilter.js'
import { SHOP_CHAINS } from '../../src/constants/shopChains.js'
import { findListedChain } from '../../src/lib/shopChains.js'
import { findChains } from './find-chains.js'
import { ADDED_SHOPS, CLOSED_CHAINS, WRONG_LISTINGS } from './corrections.js'

// Turns Overture's raw US places into the list the app searches: real, open ice
// cream shops with a full address, each one once.

// Overture's own guess, from 0 to 1, that a place exists. A large block at 0.77
// is mostly places that only one old source mentions, many of them long closed.
const MIN_CONFIDENCE = 0.8
// Big chains leave a trail of closed branches with middling scores. With this
// bar, their counts come out close to the number of branches they really have.
const MIN_CHAIN_CONFIDENCE = 0.95
const CHAIN_REGEX =
  /\b(baskin ?robbins|cold stone|dairy queen|dq|braums|tcby|maggie ?moos?|carvel|ben (and|n) jerrys|marble slab|dippin dots|haagen dazs|pinkberry|red mango|friendlys|orange julius|ritas (italian )?(ice|water ice|frozen custard)|brusters|menchies|yogurtland|orange leaf|sweet ?frog)\b/

// What Overture calls shops of a checked chain that it doesn't file under ice cream.
// Restaurants count only for chains with `servesMeals`, like Culver's, and nothing else
// does: "Rita's Grill" and "Ritas Hair Design" link to Rita's Italian Ice by mistake.
const CHAIN_CATEGORY_REGEX = /^(shopping|frozen_foods_store|chocolatier|dessert_shop)?$/

const SAME_SHOP_METERS = 150
const SAME_ADDRESS_METERS = 1000

// Trucks, carts, head offices and shops that say they closed: nowhere to walk in for a scoop
const NOT_A_SHOP_REGEX =
  /\b(trucks?|mobile|catering|caterers?|concessions?|vending|wholesale|distribut\w*|warehouse|headquarters|corporate office|franchising|rentals?|kona ice|equipment|supply|supplies|repairs?|closed)\b/

// An ice cream van, but not "Van Leeuwen" or "Van's Frozen Custard"
const VAN_REGEX = /\b(ice cream|gelato|soft serve) vans?\b|\bvans?$/

const STATES = new Set(
  (
    'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT ' +
    'NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'
  ).split(' ')
)

/** "Häagen-Dazs®" and "haagen dazs" both become "haagen dazs". */
function toPlainText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’`]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\bicecream\b/g, 'ice cream')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** The words that tell one shop from another, so "Carvel Ice Cream" is "carvel". */
function toNameKey(name) {
  const plain = toPlainText(name)
  const key = plain
    .replace(
      /\b(ice creams?|icecream|homemade|frozen|custards?|yogurts?|froyo|gelato|creamery|italian ices?|shops?|shoppe|stores?|parlou?r|grill and chill|treat|express|llc|inc|corp|co|the|and|of|real|splendid)\b/g,
      ' '
    )
    .replace(/\s+/g, '')
  return key || plain.replace(/\s+/g, '')
}

/** House number and first word of the street, enough to spot a repeated address. */
function toAddressKey(street) {
  const match = toPlainText(street).match(/^(\d+)\w* (?:(?:n|s|e|w|north|south|east|west) )?(\w+)/)
  return match ? `${match[1]} ${match[2]}` : ''
}

function tidy(value) {
  return String(value || '')
    .replace(/[®™©]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    // Some addresses are written out twice in a row
    .replace(/^(.{6,}),? \1$/, '$1')
}

function tidyName(value) {
  const name = tidy(value).replace(/,?\s+(llc|inc|corp|ltd)\.?$/i, '')
  // "SCOOPS OF JOY" reads as shouting; short names like "TCBY" stay as they are
  if (name.length > 5 && name === name.toUpperCase() && /[A-Z]{4}/.test(name)) {
    return name.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (_, before, letter) => before + letter.toUpperCase())
  }
  return name
}

function metersBetween(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const x = toRad(b.lng - a.lng) * Math.cos(toRad((a.lat + b.lat) / 2))
  const y = toRad(b.lat - a.lat)
  return Math.hypot(x, y) * 6371000
}

function toShop(raw) {
  const shop = {
    id: raw.id,
    name: tidyName(raw.name),
    category: raw.category || '',
    street: tidy(raw.street),
    city: tidy(raw.city),
    state: String(raw.state || '').replace(/^US-/, '').toUpperCase(),
    lat: Math.round(raw.lat * 1e5) / 1e5,
    lng: Math.round(raw.lng * 1e5) / 1e5,
    confidence: raw.confidence || 0,
    chain: findListedChain({ name: raw.name, websites: raw.websites }),
  }
  if (/closed/.test(raw.status || '')) return null
  const isChain = CHAIN_REGEX.test(toPlainText(shop.name))
  if (shop.confidence < (isChain ? MIN_CHAIN_CONFIDENCE : MIN_CONFIDENCE)) return null
  // The app needs a street and a city to save a shop
  if (!shop.name || !/\d/.test(shop.street) || !shop.city || !STATES.has(shop.state)) return null
  const plainName = toPlainText(shop.name)
  if (NOT_A_SHOP_REGEX.test(plainName) || VAN_REGEX.test(plainName)) return null
  if (/distributor|b2b|wholesale/.test(shop.category)) return null
  if (isIceCreamShop({ name: shop.name, categories: [shop.category] })) return shop
  const isChainShop =
    CHAIN_CATEGORY_REGEX.test(shop.category) ||
    (/(^|_)(restaurant|diner)$/.test(shop.category) &&
      SHOP_CHAINS.some((chain) => chain.id === shop.chain && chain.servesMeals))
  return shop.chain && isChainShop ? shop : null
}

/** The same name at the same address, whatever the pins on the map say. */
function toListingKey({ name, street, city, state }) {
  return [toNameKey(name), toAddressKey(street), toPlainText(city), state].join('|')
}

function getFirstWord({ name }) {
  return toPlainText(name).replace(/^(the|la|el) /, '').split(' ')[0]
}

function isSameShop(a, b) {
  const meters = metersBetween(a, b)
  if (meters > SAME_ADDRESS_METERS) return false
  const sameAddress = a.addressKey !== '' && a.addressKey === b.addressKey
  const sameName =
    a.nameKey === b.nameKey ||
    (Math.min(a.nameKey.length, b.nameKey.length) >= 4 &&
      (a.nameKey.startsWith(b.nameKey) || b.nameKey.startsWith(a.nameKey)))
  if (sameName) return sameAddress || meters <= SAME_SHOP_METERS
  // "Tink's Place" and "Tink's Snowcones" at one address are one shop
  if (!sameAddress) return false
  const [short, long] = [a.nameKey, b.nameKey].sort((x, y) => x.length - y.length)
  return getFirstWord(a) === getFirstWord(b) || (short.length >= 5 && long.includes(short))
}

/** What the database searches: plain words, without the apostrophe in "Handel's". */
function toSearchText({ name, city, state }) {
  return ` ${toPlainText([name, city, state].join(' ')).replace(/ (and|n)(?= )/g, '')}`
}

/**
 * The cleaned list, with our own corrections. Of two copies of a shop, the one
 * Overture trusts more stays.
 */
export function cleanShops(rawPlaces) {
  const wrong = new Set(WRONG_LISTINGS.map(toListingKey))
  const closedChains = CLOSED_CHAINS.map(toPlainText)
  const isWrong = (shop) =>
    wrong.has(toListingKey(shop)) ||
    closedChains.some((chain) => `${toPlainText(shop.name)} `.startsWith(`${chain} `))
  const downloaded = rawPlaces
    .map(toShop)
    .filter((shop) => shop && !isWrong(shop))
    .sort((a, b) => b.confidence - a.confidence || (a.id < b.id ? -1 : 1))
  const shops = [...ADDED_SHOPS, ...downloaded]

  // Only shops in the same or the next square of about a mile can be copies
  const squares = new Map()
  const listings = new Set()
  const kept = []
  for (const shop of shops) {
    const listing = toListingKey(shop)
    if (toAddressKey(shop.street) && listings.has(listing)) continue
    const x = Math.floor(shop.lng * 50)
    const y = Math.floor(shop.lat * 50)
    const keyed = { ...shop, nameKey: toNameKey(shop.name), addressKey: toAddressKey(shop.street) }
    const nearby = [-1, 0, 1].flatMap((dx) =>
      [-1, 0, 1].flatMap((dy) => squares.get(`${x + dx},${y + dy}`) || [])
    )
    if (nearby.some((other) => isSameShop(other, keyed))) continue
    listings.add(listing)
    squares.set(`${x},${y}`, [...(squares.get(`${x},${y}`) || []), keyed])
    const { confidence: _, ...saved } = shop
    kept.push({ ...saved, chain: shop.chain || '', search_text: toSearchText(shop) })
  }
  const chains = findChains(kept, rawPlaces)
  return kept.map((shop) => ({ ...shop, chain: shop.chain || chains.get(shop.id) || '' }))
}
