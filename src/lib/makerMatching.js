import { normalizeForMatch } from '../components/ScoopModalShared'
import { isSameShopName, normalizeBrandKey } from './brandMatching'

const MAKER_STOP_WORDS = new Set([
  'ice',
  'cream',
  'icecream',
  'creamery',
  'parlor',
  'parlour',
  'gelato',
  'gelateria',
  'frozen',
  'yogurt',
  'froyo',
  'custard',
  'sorbet',
  'scoop',
  'scoops',
  'shop',
  'shoppe',
  'company',
  'co',
  'the',
  'and',
  'of',
])

const STREET_WORD_REGEX =
  /\b(st|street|ave|avenue|blvd|boulevard|rd|road|dr|drive|ln|lane|way|pl|place|ct|court|pkwy|parkway|cir|circle|ter|terrace|pde|parade|cres|crescent|esp|esplanade|qy|quay|hwy|highway|walk|grove|rise|mews|sq|square|alley|arcade|bnd|bend|cl|close|cct|circuit|pk|park|tce|trce)\b/i

function toFiniteCoord(value) {
  if (value === null || value === undefined || value === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

/** Words like "scoop" say little about which shop it is, typos included. */
function isGenericWord(word) {
  if (MAKER_STOP_WORDS.has(word)) return true
  if (word.length < 5) return false
  for (const stop of MAKER_STOP_WORDS) {
    if (
      stop.length >= 5 &&
      stop[0] === word[0] &&
      levenshteinDistance(stop, word) === 1
    ) {
      return true
    }
  }
  return false
}

function getDistinctiveTokens(value = '') {
  const tokens = normalizeForMatch(value).split(' ').filter(Boolean)
  const filtered = tokens.filter((t) => !isGenericWord(t))
  return filtered.length > 0 ? filtered : tokens
}

function levenshteinDistance(a = '', b = '') {
  const s = String(a)
  const t = String(b)
  const m = s.length
  const n = t.length
  if (m === 0) return n
  if (n === 0) return m

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 0; i <= m; i += 1) dp[i][0] = i
  for (let j = 0; j <= n; j += 1) dp[0][j] = j

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      )
    }
  }
  return dp[m][n]
}

export function getSimilarityScore(query = '', candidate = '') {
  const qTokens = getDistinctiveTokens(query)
  const cTokens = getDistinctiveTokens(candidate)
  if (qTokens.length === 0 || cTokens.length === 0) return 0

  const qCore = qTokens.join(' ')
  const cCore = cTokens.join(' ')
  if (qCore === cCore) return 1

  const maxLen = Math.max(qCore.length, cCore.length)
  const dist = levenshteinDistance(qCore, cCore)
  const charSim = maxLen > 0 ? Math.max(0, 1 - dist / maxLen) : 0

  const tokenScores = qTokens.map((qt) => {
    let bestTokenSim = 0
    for (const ct of cTokens) {
      if (qt === ct) {
        bestTokenSim = Math.max(bestTokenSim, 1)
      } else if (
        qt.length >= 4 &&
        ct.length >= 4 &&
        (ct.startsWith(qt) || qt.startsWith(ct))
      ) {
        bestTokenSim = Math.max(bestTokenSim, 0.85)
      } else {
        const tMax = Math.max(qt.length, ct.length)
        const tSim =
          tMax > 0 ? Math.max(0, 1 - levenshteinDistance(qt, ct) / tMax) : 0
        bestTokenSim = Math.max(bestTokenSim, tSim)
      }
    }
    return bestTokenSim
  })

  const tokenAvg = tokenScores.reduce((sum, v) => sum + v, 0) / tokenScores.length
  return Math.max(charSim, tokenAvg)
}

export function findDidYouMeanMakers(query = '', makerList = [], limit = 3) {
  const cleanQuery = String(query || '').trim()
  if (cleanQuery.length < 3) return []

  const qKey = normalizeBrandKey(cleanQuery)
  const qLower = cleanQuery.toLowerCase()
  const scored = []
  const seenDisplay = new Set()

  for (const maker of makerList) {
    const mName = String(maker?.name || '').trim()
    if (!mName) continue
    const mLower = mName.toLowerCase()
    const mKey = normalizeBrandKey(mName)

    if (mLower === qLower || (qKey && mKey === qKey)) {
      continue
    }

    const score = getSimilarityScore(cleanQuery, mName)
    if (score >= 0.72) {
      const { address, city } = normalizeLocationKey(maker)
      const displayKey = maker.id || `${mLower}|${address}|${city}`
      if (seenDisplay.has(displayKey)) continue
      seenDisplay.add(displayKey)
      scored.push({ maker, score })
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.maker)
}

function looksLikeStreetSegment(segment = '') {
  const s = String(segment || '').trim()
  if (!s) return false
  return (
    /^\d+[\w\-]*\s*\/\s*\d*[\w\-]*\s+\S+/.test(s) ||
    /^\d+[\w\-\/]*\s+\S+/.test(s) ||
    /\//.test(s) ||
    STREET_WORD_REGEX.test(s)
  )
}

export function extractStreetAddress(item, cleanName = '') {
  const sources = [item, item?.raw].filter(Boolean)

  for (const src of sources) {
    if (src?.streetAddress) return String(src.streetAddress).trim()
    if (src?.street) return String(src.street).trim()

    const addr = src?.address || src?.addressdetails || {}
    if (typeof addr === 'string' && addr.trim()) return addr.trim()

    const houseNumber =
      addr.house_number || addr.houseNumber || src?.house_number || ''
    const road = addr.road || addr.street || addr.pedestrian || src?.road || ''
    const combinedRoad = [houseNumber, road]
      .map((s) => String(s || '').trim())
      .filter(Boolean)
      .join(' ')
    if (combinedRoad) return combinedRoad
  }

  const rawLabel = String(
    item?.label ||
      item?.display_name ||
      item?.addressText ||
      item?.raw?.display_name ||
      item?.raw?.label ||
      ''
  )
  const parts = rawLabel
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)

  if (parts.length >= 2) {
    const first = parts[0]
    const second = parts[1]
    const normName = cleanName.trim().toLowerCase()
    const normItemName = String(
      item?.placeName || item?.name || item?.raw?.name || ''
    )
      .trim()
      .toLowerCase()

    if (
      (normName && first.toLowerCase().includes(normName)) ||
      (normItemName && first.toLowerCase() === normItemName)
    ) {
      if (looksLikeStreetSegment(second)) {
        return second
      }
    }

    if (looksLikeStreetSegment(first)) {
      return first
    }
  }

  return ''
}

/**
 * Street address of a place-search result. Some sources repeat the shop's name
 * or only give a city when they don't know the street; those count as missing.
 */
export function getSpotStreet(spot) {
  const street = String(spot?.street || '').trim()
  const name = String(spot?.name || '').trim()
  return street.toLowerCase() === name.toLowerCase() ? '' : street
}

/** Places people visit need an address; packaged brands and Homemade don't. */
export function makerTypeNeedsAddress(type) {
  return type === 'parlor' || type === 'both'
}

export function buildAddressPreview({
  streetAddress,
  rawLabel,
  city,
  country,
  name,
}) {
  if (streetAddress) {
    const tail = [city, country].filter(Boolean).join(', ')
    return tail ? `${streetAddress} • ${tail}` : streetAddress
  }

  const cleanLabel = String(rawLabel || '').trim()
  if (cleanLabel) {
    const parts = cleanLabel
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
    const normName = String(name || '').trim().toLowerCase()
    if (parts.length > 1 && normName && parts[0].toLowerCase() === normName) {
      return parts.slice(1).join(', ')
    }
    return cleanLabel
  }

  return (
    [city, country].filter(Boolean).join(', ') || 'No street address returned'
  )
}

const SAME_STREET_SCORE = 0.8

const ADDRESS_ABBREVIATIONS = {
  street: 'st',
  avenue: 'ave',
  boulevard: 'blvd',
  road: 'rd',
  drive: 'dr',
  lane: 'ln',
  place: 'pl',
  court: 'ct',
  parkway: 'pkwy',
  highway: 'hwy',
  square: 'sq',
  terrace: 'ter',
  circle: 'cir',
  north: 'n',
  south: 's',
  east: 'e',
  west: 'w',
  northeast: 'ne',
  northwest: 'nw',
  southeast: 'se',
  southwest: 'sw',
}

// Left out when comparing street names, since maps and people often skip them
const STREET_FILLER_WORDS = new Set(Object.values(ADDRESS_ABBREVIATIONS))

function normalizeAddressKey(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(shop|suite|ste|unit|floor|fl|apt)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[a-z]+/g, (word) => ADDRESS_ABBREVIATIONS[word] || word)
}

/** The words that name a street, without house number, direction or "St". */
function getStreetNameWords(street) {
  const words = normalizeAddressKey(street).split(' ').filter(Boolean)
  const nameWords = words.filter(
    (word) => !/^\d+[a-z]?$/.test(word) && !STREET_FILLER_WORDS.has(word)
  )
  // "Highway 101" has nothing else to go by
  return nameWords.length > 0 ? nameWords : words
}

/** True if two addresses are on the same street, allowing small typos. */
export function isSameStreet(a, b) {
  const wordsA = getStreetNameWords(a)
  const wordsB = getStreetNameWords(b)
  if (wordsA.length === 0 || wordsB.length === 0) return false

  // "12th" and "13th" look alike but are different streets
  const numbered = (words) => words.filter((w) => /\d/.test(w)).join(' ')
  if (numbered(wordsA) !== numbered(wordsB)) return false

  const nameA = wordsA.join(' ')
  const nameB = wordsB.join(' ')
  const maxLen = Math.max(nameA.length, nameB.length)
  return 1 - levenshteinDistance(nameA, nameB) / maxLen >= SAME_STREET_SCORE
}

/** How far apart two addresses are, counting house number and direction. */
export function getAddressDifference(a, b) {
  return levenshteinDistance(normalizeAddressKey(a), normalizeAddressKey(b))
}

/** False for addresses in other alphabets, which street matching can't read. */
export function canCompareStreet(street) {
  return !/[^\p{Script=Latin}\P{L}]/u.test(street)
}

export function normalizeLocationKey(maker = {}) {
  const address = normalizeAddressKey(
    maker.address || maker.street_address || maker.formatted_address || ''
  )
  const city = normalizeAddressKey(maker.city || '')
  const country = normalizeAddressKey(maker.country || '')
  return { address, city, country }
}

export function hasMakerLocation(maker = {}) {
  const { address, city } = normalizeLocationKey(maker)
  const lat = toFiniteCoord(maker.lat)
  const lng = toFiniteCoord(maker.lng)
  return Boolean(address || city || (lat !== null && lng !== null))
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const R = 6371000
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function getMakerRollupIds(targetMaker, allMakers = []) {
  if (!targetMaker?.id) return []
  const rootId = targetMaker.parent_maker_id || targetMaker.id
  const ids = new Set([rootId, targetMaker.id])

  for (const m of allMakers || []) {
    if (m?.id === rootId || m?.parent_maker_id === rootId) {
      ids.add(m.id)
    }
  }
  return Array.from(ids)
}

/**
 * Returns true only when two makers represent the SAME entity/location.
 * Two rows with the same name at different addresses/cities/coords return false.
 */
export function isSameMakerLocation(a, b) {
  if (!a?.name || !b?.name) return false
  if (a.id && b.id && a.id === b.id) return true

  const nameA = normalizeBrandKey(a.name)
  const nameB = normalizeBrandKey(b.name)
  if (!nameA || nameA !== nameB) return false

  const locA = normalizeLocationKey(a)
  const locB = normalizeLocationKey(b)
  const hasLocA = hasMakerLocation(a)
  const hasLocB = hasMakerLocation(b)

  if (!hasLocA && !hasLocB) return true
  if (hasLocA !== hasLocB) return false

  const latA = toFiniteCoord(a.lat)
  const lngA = toFiniteCoord(a.lng)
  const latB = toFiniteCoord(b.lat)
  const lngB = toFiniteCoord(b.lng)
  if (
    latA !== null &&
    lngA !== null &&
    latB !== null &&
    lngB !== null &&
    haversineMeters(latA, lngA, latB, lngB) <= 75
  ) {
    return true
  }

  if (locA.address && locB.address) {
    if (locA.address !== locB.address) return false
    if (locA.city && locB.city && locA.city !== locB.city) return false
    return true
  }

  if (locA.city && locB.city) {
    return (
      locA.city === locB.city &&
      (!locA.country || !locB.country || locA.country === locB.country)
    )
  }

  return false
}

const SAME_SHOP_METERS = 250

/**
 * Looser than isSameMakerLocation: also true when two sources write the address
 * or the name of one shop differently. Another branch of a chain is still a different shop.
 */
export function isLikelySameShop(a, b) {
  if (isSameMakerLocation(a, b)) return true
  if (!isSameShopName(a?.name, b?.name)) return false
  const cityA = normalizeLocationKey(a).city
  if (
    cityA &&
    cityA === normalizeLocationKey(b).city &&
    isSameStreet(a.address, b.address)
  ) {
    return true
  }
  const coords = [a.lat, a.lng, b.lat, b.lng].map(toFiniteCoord)
  return !coords.includes(null) && haversineMeters(...coords) <= SAME_SHOP_METERS
}

const SIMILAR_NAME_SCORE = 0.72
const SAME_AREA_METERS = 1000

/**
 * Saved parlors and place-search results that a hand-typed parlor may already
 * be: a similar name in the same area, or any parlor at the same address.
 */
export function findLikelyDuplicates(candidate, places = [], limit = 3) {
  const target = normalizeLocationKey(candidate)
  const lat = toFiniteCoord(candidate.lat)
  const lng = toFiniteCoord(candidate.lng)

  return places
    .map((place) => {
      const loc = normalizeLocationKey(place)
      if (!loc.address) return null
      const placeLat = toFiniteCoord(place.lat)
      const placeLng = toFiniteCoord(place.lng)
      const meters =
        lat !== null && lng !== null && placeLat !== null && placeLng !== null
          ? haversineMeters(lat, lng, placeLat, placeLng)
          : null
      const sameCity = Boolean(target.city) && target.city === loc.city
      const sameArea =
        sameCity || (meters !== null && meters <= SAME_AREA_METERS)
      const sameAddress = sameCity && target.address === loc.address
      const score = getSimilarityScore(candidate.name, place.name)
      if (!sameAddress && !(sameArea && score >= SIMILAR_NAME_SCORE)) {
        return null
      }
      return { place, rank: score + (sameAddress ? 1 : 0) }
    })
    .filter(Boolean)
    .sort((a, b) => b.rank - a.rank)
    .slice(0, limit)
    .map((entry) => entry.place)
}
