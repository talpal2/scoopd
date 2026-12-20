import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { compressScoopImage } from '../lib/imageUtils'
import {
  geocodeLocationQuery,
  searchNearbyParlors,
  suggestParlorLocations,
  formatDistance,
} from '../lib/parlorSearch'
import { ICE_CREAM_STYLES, VESSELS, DEFAULT_TASTING_NOTES } from '../constants/iceCreamOptions'
import {
  X,
  Camera,
  MapPin,
  Plus,
  Sparkles,
  Trash2,
  Navigation,
  Loader2,
  Search,
  Home,
  ChefHat,
  Check,
  ChevronDown,
  UserPlus,
} from 'lucide-react'

export const SCOOPD_AT_HOME_LABEL = "Scoop'd at Home!"
export const HOMEMADE_MAKER_NAME = 'Homemade'

export function isCheckInAtHome(checkInOrMaker) {
  if (!checkInOrMaker) return false
  if (typeof checkInOrMaker.is_at_home === 'boolean') {
    return checkInOrMaker.is_at_home
  }
  const label = String(checkInOrMaker.location_label || '').trim().toLowerCase()
  return label === SCOOPD_AT_HOME_LABEL.toLowerCase()
}

const RATING_VALUES = Array.from({ length: 11 }, (_, idx) => idx * 0.5)
const MIN_CHECK_IN_RATING = 0.5
const MAX_CHECK_IN_RATING = 5.0

function sanitizeRating(value, fallback = 4.0) {
  const numeric = Number(value)
  const fallbackNumeric = Number(fallback)
  const base = Number.isFinite(numeric)
    ? numeric
    : Number.isFinite(fallbackNumeric)
      ? fallbackNumeric
      : 4.0
  const clamped = Math.min(MAX_CHECK_IN_RATING, Math.max(MIN_CHECK_IN_RATING, base))
  return Math.round(clamped * 2) / 2
}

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

function getDefaultAtHomeVessel() {
  if (VESSELS.includes('Pint')) return 'Pint'
  if (VESSELS.includes('Cup')) return 'Cup'
  return VESSELS[0] || ''
}

function normalizeForMatch(value = '') {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function getDistinctiveTokens(value = '') {
  const tokens = normalizeForMatch(value).split(' ').filter(Boolean)
  const filtered = tokens.filter((t) => !MAKER_STOP_WORDS.has(t))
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

function getSimilarityScore(query = '', candidate = '') {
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
      } else if (qt.length >= 4 && ct.length >= 4 && (ct.startsWith(qt) || qt.startsWith(ct))) {
        bestTokenSim = Math.max(bestTokenSim, 0.85)
      } else {
        const tMax = Math.max(qt.length, ct.length)
        const tSim = tMax > 0 ? Math.max(0, 1 - levenshteinDistance(qt, ct) / tMax) : 0
        bestTokenSim = Math.max(bestTokenSim, tSim)
      }
    }
    return bestTokenSim
  })

  const tokenAvg = tokenScores.reduce((sum, v) => sum + v, 0) / tokenScores.length
  return Math.max(charSim, tokenAvg)
}

function findDidYouMeanMakers(query = '', makerList = [], limit = 3) {
  const cleanQuery = String(query || '').trim()
  if (cleanQuery.length < 3) return []

  const qLower = cleanQuery.toLowerCase()
  const scored = []
  const seenDisplay = new Set()

  for (const maker of makerList) {
    const mName = String(maker?.name || '').trim()
    if (!mName) continue
    const mLower = mName.toLowerCase()

    if (mLower === qLower || mLower.includes(qLower) || qLower.includes(mLower)) {
      continue
    }

    const score = getSimilarityScore(cleanQuery, mName)
    if (score >= 0.72) {
      const displayKey = `${mLower}|${(maker.city || '').trim().toLowerCase()}`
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

function createFlavorEntry(overrides = {}) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: '',
    baseStyle: ICE_CREAM_STYLES[0] || '',
    selectedFlavorId: null,
    similarFlavors: [],
    rating: 4.0,
    ...overrides,
  }
}

function parseCityAndCountry(label, fallbackCountry = '') {
  const parts = String(label || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length === 0) return { city: '', country: fallbackCountry }
  if (parts.length === 1) return { city: parts[0], country: fallbackCountry }
  return {
    city: parts[0],
    country: parts[parts.length - 1] || fallbackCountry,
  }
}

const STREET_WORD_REGEX =
  /\b(st|street|ave|avenue|blvd|boulevard|rd|road|dr|drive|ln|lane|way|pl|place|ct|court|pkwy|parkway|cir|circle|ter|terrace|pde|parade|cres|crescent|esp|esplanade|qy|quay|hwy|highway|walk|grove|rise|mews|sq|square|alley|arcade|bnd|bend|cl|close|cct|circuit|pk|park|tce|trce)\b/i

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

function extractStreetAddress(item, cleanName = '') {
  const sources = [item, item?.raw].filter(Boolean)

  for (const src of sources) {
    if (src?.streetAddress) return String(src.streetAddress).trim()
    if (src?.street) return String(src.street).trim()

    const addr = src?.address || src?.addressdetails || {}
    if (typeof addr === 'string' && addr.trim()) return addr.trim()

    const houseNumber = addr.house_number || addr.houseNumber || src?.house_number || ''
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
    const normItemName = String(item?.placeName || item?.name || item?.raw?.name || '')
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

export function formatStoreAddress(storeOrCheckIn) {
  if (isCheckInAtHome(storeOrCheckIn)) {
    return ''
  }

  const maker =
    storeOrCheckIn?.makers ?? storeOrCheckIn?.flavors?.makers ?? storeOrCheckIn ?? {}
  if (maker?.type === 'packaged_brand' && !maker?.address && !maker?.city) {
    return ''
  }

  const item = storeOrCheckIn?.makers ? storeOrCheckIn : {}

  const street =
    maker.address ||
    maker.street_address ||
    maker.formatted_address ||
    item.checkin_address ||
    item.address ||
    ''

  const city = maker.city || item.city || ''
  const region = maker.state || maker.region || ''
  const postalCode = maker.postal_code || maker.zip || ''
  const country = maker.country || item.country || ''

  const cityRegionZip = [
    city,
    [region, postalCode].filter(Boolean).join(' '),
  ]
    .filter(Boolean)
    .join(', ')

  const parts = [street, cityRegionZip, country].filter(Boolean)

  const deduped = []
  for (const part of parts) {
    const normalized = String(part).trim()
    if (!normalized) continue
    const alreadyIncluded = deduped.some((existing) =>
      existing.toLowerCase().includes(normalized.toLowerCase())
    )
    if (!alreadyIncluded) {
      deduped.push(normalized)
    }
  }

  return deduped.join(', ')
}

function formatMakerTypeLabel(type) {
  if (type === 'parlor') return 'Parlor'
  if (type === 'packaged_brand') return 'Brand'
  return 'Parlor & Brand'
}

function buildAddressPreview({ streetAddress, rawLabel, city, country, name }) {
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

  return [city, country].filter(Boolean).join(', ') || 'No street address returned'
}

function hasValidCoords(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  )
}

function getUserDisplayName(user) {
  const display = String(user?.display_name || '').trim()
  if (display) return display
  return user?.username ? `@${user.username}` : 'Scooper'
}

export default function LogScoopModal({
  userId,
  initialMakerName = '',
  selectedParlor = null,
  onClose,
  onSaved,
}) {
  const initialAtHome = Boolean(selectedParlor?.is_at_home)

  const [makers, setMakers] = useState([])
  const [makerScoopCounts, setMakerScoopCounts] = useState({})
  const [selectedMakerId, setSelectedMakerId] = useState('')
  const [makerSearchQuery, setMakerSearchQuery] = useState('')
  const [showMakerDropdown, setShowMakerDropdown] = useState(false)

  const [isAtHome, setIsAtHome] = useState(initialAtHome)
  const [showNewMaker, setShowNewMaker] = useState(false)
  const [newMakerName, setNewMakerName] = useState('')
  const [newMakerType, setNewMakerType] = useState(() =>
    initialAtHome ? 'packaged_brand' : 'parlor'
  )
  const [newMakerAddress, setNewMakerAddress] = useState('')
  const [newMakerCity, setNewMakerCity] = useState('')
  const [newMakerCountry, setNewMakerCountry] = useState('')
  const [newMakerCoords, setNewMakerCoords] = useState(null)
  const [selectedMatchAddress, setSelectedMatchAddress] = useState('')
  const [locationCheckedForKey, setLocationCheckedForKey] = useState('')
  const [didYouMeanDismissed, setDidYouMeanDismissed] = useState(false)

  const [parlorMatches, setParlorMatches] = useState([])
  const [searchingParlor, setSearchingParlor] = useState(false)
  const [parlorSearchError, setParlorSearchError] = useState('')

  const [citySuggestions, setCitySuggestions] = useState([])
  const [loadingCitySuggestions, setLoadingCitySuggestions] = useState(false)
  const [showCityDropdown, setShowCityDropdown] = useState(false)

  const [showNearbyPicker, setShowNearbyPicker] = useState(false)
  const [nearbyParlors, setNearbyParlors] = useState([])
  const [loadingNearby, setLoadingNearby] = useState(false)
  const [nearbyError, setNearbyError] = useState('')
  const [selectingSpotId, setSelectingSpotId] = useState(null)
  const [selectingHomemade, setSelectingHomemade] = useState(false)

  // Tagged users (mutual follows)
  const [mutualCandidates, setMutualCandidates] = useState([])
  const [selectedTaggedUsers, setSelectedTaggedUsers] = useState([])
  const [tagQuery, setTagQuery] = useState('')
  const [showTagDropdown, setShowTagDropdown] = useState(false)

  const [flavors, setFlavors] = useState(() => [createFlavorEntry()])
  const [ratingMode, setRatingMode] = useState('combo')
  const [comboRating, setComboRating] = useState(4.0)

  const [vessel, setVessel] = useState(() =>
    initialAtHome ? getDefaultAtHomeVessel() : VESSELS[0] || ''
  )
  const [selectedNotes, setSelectedNotes] = useState([])
  const [customNote, setCustomNote] = useState('')
  const [comment, setComment] = useState('')
  const [photoFile, setPhotoFile] = useState(null)
  const [gpsCoords, setGpsCoords] = useState(null)

  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const creatingMakerRef = useRef(new Set())
  const initializedRef = useRef(false)
  const cityDropdownRef = useRef(null)
  const makerComboboxRef = useRef(null)
  const tagComboboxRef = useRef(null)

  const isMultiFlavor = flavors.length > 1
  const targetMakerName = (selectedParlor?.name || initialMakerName || '').trim()

  const individualAvgRating = useMemo(() => {
    if (!isMultiFlavor || ratingMode !== 'individual') return null
    const sum = flavors.reduce(
      (acc, entry) => acc + sanitizeRating(entry.rating, 4.0),
      0
    )
    return sum / flavors.length
  }, [flavors, isMultiFlavor, ratingMode])

  const snappedIndividualAvgRating = useMemo(() => {
    if (individualAvgRating == null) return null
    return sanitizeRating(individualAvgRating, 4.0)
  }, [individualAvgRating])

  useEffect(() => {
    function handleClickOutside(e) {
      if (cityDropdownRef.current && !cityDropdownRef.current.contains(e.target)) {
        setShowCityDropdown(false)
      }
      if (makerComboboxRef.current && !makerComboboxRef.current.contains(e.target)) {
        setShowMakerDropdown(false)
      }
      if (tagComboboxRef.current && !tagComboboxRef.current.contains(e.target)) {
        setShowTagDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    let active = true
    async function loadMutualFollowers() {
      if (!userId) return
      const { data: followsRows } = await supabase
        .from('follows')
        .select('follower_id, following_id')
        .or(`follower_id.eq.${userId},following_id.eq.${userId}`)

      if (!active) return
      const following = new Set()
      const followers = new Set()
      for (const row of followsRows || []) {
        if (row.follower_id === userId) following.add(row.following_id)
        if (row.following_id === userId) followers.add(row.follower_id)
      }
      const mutualIds = [...following].filter((id) => followers.has(id) && id !== userId)
      if (mutualIds.length === 0) return

      const { data: profiles } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .in('id', mutualIds)
        .order('display_name', { ascending: true })

      if (active && Array.isArray(profiles)) {
        setMutualCandidates(profiles)
      }
    }
    loadMutualFollowers()
    return () => {
      active = false
    }
  }, [userId])

  const filteredTagCandidates = useMemo(() => {
    const selectedIds = new Set(selectedTaggedUsers.map((u) => u.id))
    const q = tagQuery.trim().toLowerCase()
    return mutualCandidates
      .filter((u) => !selectedIds.has(u.id))
      .filter((u) => {
        if (!q) return true
        return (
          String(u.display_name || '').toLowerCase().includes(q) ||
          String(u.username || '').toLowerCase().includes(q)
        )
      })
  }, [mutualCandidates, selectedTaggedUsers, tagQuery])

  useEffect(() => {
    if (isAtHome) {
      setShowNearbyPicker(false)
      return
    }
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => {}
      )
    }
  }, [isAtHome])

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true

    async function initModal() {
      const loadedMakers = await loadMakers()
      if (targetMakerName) {
        await ensureInitialMaker(targetMakerName, loadedMakers)
      }
    }

    initModal()
  }, [targetMakerName])

  const eligibleMakers = useMemo(() => {
    return isAtHome ? makers.filter((m) => m.type !== 'parlor') : makers
  }, [makers, isAtHome])

  const filteredMakers = useMemo(() => {
    const q = makerSearchQuery.trim().toLowerCase()
    const activeObj = eligibleMakers.find((m) => m.id === selectedMakerId)
    const activeLabel = activeObj ? activeObj.name.trim().toLowerCase() : ''

    if (!q || q === activeLabel) {
      return eligibleMakers
    }

    return eligibleMakers.filter((m) => {
      const haystack = [
        m.name,
        m.address,
        m.city,
        m.country,
        formatMakerTypeLabel(m.type),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      return haystack.includes(q)
    })
  }, [eligibleMakers, makerSearchQuery, selectedMakerId])

  const searchDidYouMeanMakers = useMemo(() => {
    const q = makerSearchQuery.trim()
    if (!q || selectedMakerId) return []
    const hasSubstringMatch = eligibleMakers.some((m) =>
      m.name.toLowerCase().includes(q.toLowerCase())
    )
    if (hasSubstringMatch) return []
    return findDidYouMeanMakers(q, eligibleMakers, 3)
  }, [makerSearchQuery, selectedMakerId, eligibleMakers])

  const newMakerDidYouMean = useMemo(() => {
    const name = newMakerName.trim()
    if (!name) return []
    const exactOrContains = eligibleMakers.some(
      (m) =>
        m.name.toLowerCase() === name.toLowerCase() ||
        m.name.toLowerCase().includes(name.toLowerCase())
    )
    if (exactOrContains) return []
    return findDidYouMeanMakers(name, eligibleMakers, 3)
  }, [newMakerName, eligibleMakers])

  function handleSelectExistingMaker(maker) {
    setSelectedMakerId(maker.id)
    setMakerSearchQuery(maker.name)
    setDidYouMeanDismissed(false)
    setShowMakerDropdown(false)
    setShowNewMaker(false)
    setShowNearbyPicker(false)
  }

  function handleStartNewMakerWithName(prefillName = '') {
    const clean = prefillName.trim()
    setNewMakerName(clean)
    setNewMakerType(isAtHome ? 'packaged_brand' : 'parlor')
    setNewMakerAddress('')
    setNewMakerCity('')
    setNewMakerCountry('')
    setNewMakerCoords(null)
    setSelectedMatchAddress('')
    setLocationCheckedForKey('')
    setDidYouMeanDismissed(false)
    setParlorMatches([])
    setParlorSearchError('')
    setShowNewMaker(true)
    setShowNearbyPicker(false)
    setShowMakerDropdown(false)
  }

  useEffect(() => {
    if (!showNewMaker || isAtHome) return
    const query = newMakerCity.trim()
    if (query.length < 2) {
      setCitySuggestions([])
      setLoadingCitySuggestions(false)
      return
    }

    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setLoadingCitySuggestions(true)
      try {
        const existingMatches = []
        const seenKeys = new Set()
        for (const m of makers) {
          if (!m.city) continue
          if (m.city.toLowerCase().includes(query.toLowerCase())) {
            const key = `${m.city.toLowerCase()}|${(m.country || '').toLowerCase()}`
            if (!seenKeys.has(key)) {
              seenKeys.add(key)
              existingMatches.push({
                id: `saved-${key}`,
                city: m.city,
                country: m.country || '',
                label: m.country ? `${m.city}, ${m.country}` : m.city,
                lat: hasValidCoords(m.lat, m.lng) ? m.lat : null,
                lng: hasValidCoords(m.lat, m.lng) ? m.lng : null,
              })
            }
          }
        }

        const remoteMatches = await geocodeLocationQuery(query, controller.signal)
        const parsedRemote = (Array.isArray(remoteMatches) ? remoteMatches : [])
          .map((item) => {
            const parsed = parseCityAndCountry(item.label, item.country || '')
            const city = item.city || parsed.city
            const country = item.country || parsed.country
            return {
              id: item.id || `${city}-${country}-${item.lat}`,
              city,
              country,
              label: item.label || (country ? `${city}, ${country}` : city),
              lat: hasValidCoords(item.lat, item.lng) ? item.lat : null,
              lng: hasValidCoords(item.lat, item.lng) ? item.lng : null,
            }
          })
          .filter((item) => {
            if (!item.city) return false
            const key = `${item.city.toLowerCase()}|${(item.country || '').toLowerCase()}`
            if (seenKeys.has(key)) return false
            seenKeys.add(key)
            return true
          })

        setCitySuggestions([...existingMatches, ...parsedRemote].slice(0, 6))
      } catch (err) {
        if (err?.name !== 'AbortError') {
          setCitySuggestions([])
        }
      } finally {
        setLoadingCitySuggestions(false)
      }
    }, 250)

    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [newMakerCity, showNewMaker, isAtHome, makers])

  async function handleSelectHomemade() {
    setErrorMsg('')
    setShowNewMaker(false)
    setShowNearbyPicker(false)
    setShowMakerDropdown(false)
    setSelectingHomemade(true)

    try {
      const normalized = HOMEMADE_MAKER_NAME.toLowerCase()
      const existing = makers.find((m) => m.name.trim().toLowerCase() === normalized)
      if (existing) {
        setSelectedMakerId(existing.id)
        setMakerSearchQuery(existing.name)
        return
      }

      const { data: dbExisting } = await supabase
        .from('makers')
        .select('*')
        .ilike('name', HOMEMADE_MAKER_NAME)
        .limit(1)
        .maybeSingle()

      if (dbExisting) {
        setMakers((prev) => mergeMakerList(prev, dbExisting))
        setSelectedMakerId(dbExisting.id)
        setMakerSearchQuery(dbExisting.name)
        return
      }

      const { data: created, error } = await supabase
        .from('makers')
        .insert({
          name: HOMEMADE_MAKER_NAME,
          type: 'both',
          address: null,
          city: null,
          country: null,
          lat: null,
          lng: null,
          created_by: userId,
        })
        .select()
        .single()

      if (error) throw error
      setMakers((prev) => mergeMakerList(prev, created))
      setSelectedMakerId(created.id)
      setMakerSearchQuery(created.name)
    } catch (err) {
      setErrorMsg(err.message || 'Could not select Homemade.')
    } finally {
      setSelectingHomemade(false)
    }
  }

  async function runLocationLookup({
    name = newMakerName,
    address = newMakerAddress,
    city = newMakerCity,
    country = newMakerCountry,
  } = {}) {
    if (isAtHome) return []
    const cleanName = String(name || '').trim()
    const cleanAddress = String(address || '').trim()
    const cleanCity = String(city || '').trim()
    const cleanCountry = String(country || '').trim()

    if (!cleanName && !cleanCity && !cleanAddress) {
      setParlorSearchError('Enter a parlor/brand name, address, or city first.')
      return []
    }

    const lookupKey = `${cleanName.toLowerCase()}|${cleanAddress.toLowerCase()}|${cleanCity.toLowerCase()}|${cleanCountry.toLowerCase()}`
    setLocationCheckedForKey(lookupKey)
    setParlorSearchError('')
    setSearchingParlor(true)

    try {
      const combined = []
      const seen = new Set()

      for (const m of makers) {
        const nameHit = cleanName && m.name.toLowerCase().includes(cleanName.toLowerCase())
        const cityHit = cleanCity && (m.city || '').toLowerCase().includes(cleanCity.toLowerCase())
        if (nameHit || (cleanCity && nameHit && cityHit)) {
          const key = `maker-${m.id}`
          if (!seen.has(key)) {
            seen.add(key)
            const streetAddress = extractStreetAddress(m, cleanName)
            combined.push({
              id: key,
              name: m.name,
              suggestedName: m.name,
              streetAddress,
              city: m.city || '',
              country: m.country || '',
              previewText: buildAddressPreview({
                streetAddress,
                rawLabel: '',
                city: m.city || '',
                country: m.country || '',
                name: m.name,
              }),
              lat: hasValidCoords(m.lat, m.lng) ? m.lat : null,
              lng: hasValidCoords(m.lat, m.lng) ? m.lng : null,
              sourceLabel: 'Saved',
            })
          }
        }
      }

      const query = [cleanName, cleanAddress, cleanCity, cleanCountry].filter(Boolean).join(', ')
      const suggestions = await suggestParlorLocations({
        query,
        lat: null,
        lng: null,
      })

      for (const item of Array.isArray(suggestions) ? suggestions : []) {
        const rawLabel =
          item.label ||
          item.display_name ||
          item.addressText ||
          item.raw?.display_name ||
          item.raw?.label ||
          ''
        const parts = rawLabel
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean)
        const parsed = parseCityAndCountry(rawLabel, item.country || '')
        const streetAddress = extractStreetAddress(item, cleanName)
        const resolvedCity = item.city || parsed.city
        const resolvedCountry = item.country || parsed.country
        const lat = hasValidCoords(item.lat, item.lng) ? item.lat : null
        const lng = hasValidCoords(item.lat, item.lng) ? item.lng : null

        const explicitPlaceName = String(item.placeName || '').trim()
        const displayTitle =
          explicitPlaceName ||
          item.name ||
          (parts.length > 0 ? parts[0] : cleanName || 'Parlor')

        const previewText = buildAddressPreview({
          streetAddress,
          rawLabel,
          city: resolvedCity,
          country: resolvedCountry,
          name: explicitPlaceName || item.name || displayTitle,
        })

        const key = `${displayTitle.toLowerCase()}|${previewText.toLowerCase()}|${lat ?? ''}|${lng ?? ''}`
        if (seen.has(key)) continue
        seen.add(key)

        combined.push({
          id: item.id || key,
          name: displayTitle,
          suggestedName: explicitPlaceName,
          streetAddress,
          city: resolvedCity,
          country: resolvedCountry,
          previewText,
          lat,
          lng,
          sourceLabel:
            item.isSuggestedParlor
              ? 'Suggested parlor'
              : lat !== null && lng !== null
                ? 'Exact coords'
                : 'Location match',
        })
      }

      const topMatches = combined.slice(0, 6)
      setParlorMatches(topMatches)
      if (topMatches.length === 0) {
        setParlorSearchError(
          'No matching locations found. You can still save with the fields above.'
        )
      }
      return topMatches
    } catch (err) {
      setParlorSearchError(err.message || 'Could not search matching parlors.')
      setParlorMatches([])
      return []
    } finally {
      setSearchingParlor(false)
    }
  }

  async function handleSearchMatchingParlor() {
    await runLocationLookup()
  }

  function handleApplyParlorMatch(match) {
    const suggested = String(match.suggestedName || '').trim()
    if (suggested) {
      setNewMakerName(suggested)
      setDidYouMeanDismissed(false)
    }
    if (match.streetAddress) {
      setNewMakerAddress(match.streetAddress)
    }
    if (match.city) {
      setNewMakerCity(match.city)
    }
    if (match.country) {
      setNewMakerCountry(match.country)
    }
    setSelectedMatchAddress(match.previewText || match.streetAddress || '')
    if (hasValidCoords(match.lat, match.lng)) {
      setNewMakerCoords({ lat: match.lat, lng: match.lng })
    }
    setParlorMatches([])
    setParlorSearchError('')
  }

  useEffect(() => {
    if (!selectedMakerId) return

    const timers = flavors.map((entry) => {
      const query = entry.name.trim()
      if (entry.selectedFlavorId || query.length < 2) {
        return null
      }

      return setTimeout(async () => {
        const { data } = await supabase.rpc('search_similar_flavors', {
          target_maker_id: selectedMakerId,
          search_query: query,
        })
        if (data) {
          setFlavors((prev) =>
            prev.map((item) =>
              item.id === entry.id && !item.selectedFlavorId
                ? { ...item, similarFlavors: data }
                : item
            )
          )
        }
      }, 200)
    })

    return () => {
      timers.forEach((t) => t && clearTimeout(t))
    }
  }, [flavors, selectedMakerId])

  function mergeMakerList(prev, incoming) {
    const normalizedIncomingName = incoming.name.trim().toLowerCase()
    const filtered = prev.filter(
      (m) => m.id !== incoming.id && m.name.trim().toLowerCase() !== normalizedIncomingName
    )
    return [...filtered, incoming].sort((a, b) => a.name.localeCompare(b.name))
  }

  async function resolveCityLevelCoords(city, country) {
    const cleanCity = (city || '').trim()
    const cleanCountry = (country || '').trim()
    if (!cleanCity && !cleanCountry) return null

    const matchingMaker = makers.find(
      (m) =>
        hasValidCoords(m.lat, m.lng) &&
        cleanCity &&
        (m.city || '').trim().toLowerCase() === cleanCity.toLowerCase() &&
        (!cleanCountry || (m.country || '').trim().toLowerCase() === cleanCountry.toLowerCase())
    )
    if (matchingMaker) {
      return { lat: matchingMaker.lat, lng: matchingMaker.lng }
    }

    const query = [cleanCity, cleanCountry].filter(Boolean).join(', ')
    const results = await geocodeLocationQuery(query)
    if (Array.isArray(results) && results.length > 0) {
      const first = results.find((r) => hasValidCoords(r.lat, r.lng))
      if (first) {
        return { lat: first.lat, lng: first.lng }
      }
    }
    return null
  }

  async function ensureInitialMaker(nameToMatch, currentMakers = makers) {
    const normalized = nameToMatch.trim().toLowerCase()
    if (!normalized) return null

    const incomingAddress =
      (
        selectedParlor?.address ||
        selectedParlor?.street ||
        extractStreetAddress(selectedParlor, nameToMatch)
      ).trim() || null

    const matched = currentMakers.find(
      (m) => m.name.trim().toLowerCase() === normalized
    )
    if (matched) {
      setSelectedMakerId(matched.id)
      setMakerSearchQuery(matched.name)
      if (!isAtHome && !matched.address && incomingAddress) {
        const { data: updated } = await supabase
          .from('makers')
          .update({ address: incomingAddress })
          .eq('id', matched.id)
          .select()
          .single()
        if (updated) {
          setMakers((prev) => mergeMakerList(prev, updated))
        }
      }
      return matched.id
    }

    if (!userId || creatingMakerRef.current.has(normalized)) {
      return null
    }

    creatingMakerRef.current.add(normalized)
    try {
      const { data: existingDb } = await supabase
        .from('makers')
        .select('*')
        .ilike('name', nameToMatch.trim())
        .limit(1)
        .maybeSingle()

      if (existingDb) {
        let resolvedMaker = existingDb
        if (!isAtHome && !existingDb.address && incomingAddress) {
          const { data: updated } = await supabase
            .from('makers')
            .update({ address: incomingAddress })
            .eq('id', existingDb.id)
            .select()
            .single()
          if (updated) resolvedMaker = updated
        }
        setMakers((prev) => mergeMakerList(prev, resolvedMaker))
        setSelectedMakerId(resolvedMaker.id)
        setMakerSearchQuery(resolvedMaker.name)
        return resolvedMaker.id
      }

      const parlorLat = selectedParlor?.lat
      const parlorLng = selectedParlor?.lng ?? selectedParlor?.lon
      let resolvedCoords =
        !isAtHome && hasValidCoords(parlorLat, parlorLng)
          ? { lat: parlorLat, lng: parlorLng }
          : null

      if (!isAtHome && !resolvedCoords && (selectedParlor?.city || selectedParlor?.country)) {
        resolvedCoords = await resolveCityLevelCoords(
          selectedParlor?.city,
          selectedParlor?.country
        )
      }

      const resolvedType = isAtHome
        ? selectedParlor?.type === 'both'
          ? 'both'
          : 'packaged_brand'
        : 'parlor'

      const { data, error } = await supabase
        .from('makers')
        .insert({
          name: nameToMatch.trim(),
          type: resolvedType,
          address: isAtHome ? null : incomingAddress,
          city: isAtHome ? null : selectedParlor?.city || null,
          country: isAtHome ? null : selectedParlor?.country || null,
          lat: isAtHome ? null : (resolvedCoords?.lat ?? null),
          lng: isAtHome ? null : (resolvedCoords?.lng ?? null),
          created_by: userId,
        })
        .select()
        .single()

      if (!error && data) {
        setMakers((prev) => mergeMakerList(prev, data))
        setSelectedMakerId(data.id)
        setMakerSearchQuery(data.name)
        return data.id
      }

      return null
    } finally {
      creatingMakerRef.current.delete(normalized)
    }
  }

  async function loadMakerScoopCounts() {
    const { data, error } = await supabase
      .from('check_ins')
      .select(`
        id,
        flavors (
          maker_id
        )
      `)

    if (error || !Array.isArray(data)) return

    const counts = {}
    for (const row of data) {
      const makerId = row.flavors?.maker_id
      if (!makerId) continue
      counts[makerId] = (counts[makerId] || 0) + 1
    }
    setMakerScoopCounts(counts)
  }

  async function loadMakers() {
    const [{ data }] = await Promise.all([
      supabase.from('makers').select('*').order('name', { ascending: true }),
      loadMakerScoopCounts(),
    ])
    const list = Array.isArray(data) ? data : []
    setMakers(list)

    if (targetMakerName) {
      const matched = list.find(
        (m) => m.name.trim().toLowerCase() === targetMakerName.toLowerCase()
      )
      if (matched) {
        setSelectedMakerId(matched.id)
        setMakerSearchQuery(matched.name)
        return list
      }
    }

    return list
  }

  async function handleFindNearMe() {
    if (isAtHome) return
    if (showNearbyPicker && nearbyParlors.length > 0) {
      setShowNearbyPicker(false)
      return
    }

    setShowNearbyPicker(true)
    setShowNewMaker(false)
    setShowMakerDropdown(false)
    setNearbyError('')
    setLoadingNearby(true)

    try {
      let activeCoords = gpsCoords
      if (!activeCoords) {
        if (!navigator.geolocation) {
          throw new Error('Location is not supported by your browser.')
        }
        activeCoords = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            () => reject(new Error('Location permission denied. Enable location or add a parlor manually.')),
            { enableHighAccuracy: true, timeout: 8000 }
          )
        })
        setGpsCoords(activeCoords)
      }

      const payload = await searchNearbyParlors({
        lat: activeCoords.lat,
        lng: activeCoords.lng,
        radiusMeters: 3219,
      })
      const spots = Array.isArray(payload?.results) ? payload.results : []
      setNearbyParlors(spots.slice(0, 12))
      if (spots.length === 0) {
        setNearbyError('No parlors found within 2 miles. Try "+ Add New" to enter it manually.')
      }
    } catch (err) {
      setNearbyError(err.message || 'Could not load nearby parlors.')
      setNearbyParlors([])
    } finally {
      setLoadingNearby(false)
    }
  }

  async function handlePickNearbyParlor(spot) {
    if (isAtHome) return
    setErrorMsg('')
    const normalized = spot.name.trim().toLowerCase()
    const spotAddress =
      (spot.street || spot.address || extractStreetAddress(spot, spot.name)).trim() || null

    const existing = makers.find(
      (m) => m.name.trim().toLowerCase() === normalized
    )
    if (existing) {
      if (!existing.address && spotAddress) {
        const { data: updated } = await supabase
          .from('makers')
          .update({ address: spotAddress })
          .eq('id', existing.id)
          .select()
          .single()
        if (updated) {
          setMakers((prev) => mergeMakerList(prev, updated))
        }
      }
      setSelectedMakerId(existing.id)
      setMakerSearchQuery(existing.name)
      setShowNearbyPicker(false)
      return
    }

    if (creatingMakerRef.current.has(normalized)) return
    creatingMakerRef.current.add(normalized)
    setSelectingSpotId(spot.id)
    try {
      const { data: existingDb } = await supabase
        .from('makers')
        .select('*')
        .ilike('name', spot.name.trim())
        .limit(1)
        .maybeSingle()

      if (existingDb) {
        let resolvedMaker = existingDb
        if (!existingDb.address && spotAddress) {
          const { data: updated } = await supabase
            .from('makers')
            .update({ address: spotAddress })
            .eq('id', existingDb.id)
            .select()
            .single()
          if (updated) resolvedMaker = updated
        }
        setMakers((prev) => mergeMakerList(prev, resolvedMaker))
        setSelectedMakerId(resolvedMaker.id)
        setMakerSearchQuery(resolvedMaker.name)
        setShowNearbyPicker(false)
        return
      }

      const spotLat = spot.lat
      const spotLng = spot.lng ?? spot.lon
      let resolvedCoords = hasValidCoords(spotLat, spotLng)
        ? { lat: spotLat, lng: spotLng }
        : null

      if (!resolvedCoords && (spot.city || spot.country)) {
        resolvedCoords = await resolveCityLevelCoords(spot.city, spot.country)
      }

      const { data, error } = await supabase
        .from('makers')
        .insert({
          name: spot.name.trim(),
          type: 'parlor',
          address: spotAddress,
          city: spot.city || null,
          country: spot.country || null,
          lat: resolvedCoords?.lat ?? null,
          lng: resolvedCoords?.lng ?? null,
          created_by: userId,
        })
        .select()
        .single()

      if (error) throw error

      setMakers((prev) => mergeMakerList(prev, data))
      setSelectedMakerId(data.id)
      setMakerSearchQuery(data.name)
      setShowNearbyPicker(false)
    } catch (err) {
      setErrorMsg(err.message)
    } finally {
      creatingMakerRef.current.delete(normalized)
      setSelectingSpotId(null)
    }
  }

  function updateFlavorEntry(id, patch) {
    setFlavors((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  function handleAddFlavor() {
    setFlavors((prev) => [
      ...prev,
      createFlavorEntry({
        baseStyle: prev[0]?.baseStyle || ICE_CREAM_STYLES[0] || '',
      }),
    ])
  }

  function handleRemoveFlavor(id) {
    setFlavors((prev) => {
      if (prev.length <= 1) return prev
      const next = prev.filter((item) => item.id !== id)
      if (next.length === 1) {
        setRatingMode('combo')
      }
      return next
    })
  }

  function toggleNote(note) {
    setSelectedNotes((prev) =>
      prev.includes(note) ? prev.filter((item) => item !== note) : [...prev, note]
    )
  }

  function handleAddCustomNote(e) {
    e.preventDefault()
    const clean = customNote.trim()
    if (!clean) return
    if (!selectedNotes.includes(clean)) {
      setSelectedNotes((prev) => [...prev, clean])
    }
    setCustomNote('')
  }

  async function handleCreateMaker(e) {
    e.preventDefault()
    setErrorMsg('')
    const cleanName = newMakerName.trim()
    const cleanAddress = isAtHome
      ? ''
      : newMakerAddress.trim() || selectedMatchAddress.trim()
    const cleanCity = isAtHome ? '' : newMakerCity.trim()
    const cleanCountry = isAtHome ? '' : newMakerCountry.trim()
    if (!cleanName) return

    const safeMakerType =
      isAtHome && newMakerType === 'parlor' ? 'packaged_brand' : newMakerType

    // Prevent creating an obvious duplicate row in `makers`
    const normNewName = normalizeForMatch(cleanName)
    const normNewCity = normalizeForMatch(cleanCity)
    const localDuplicate = makers.find((m) => {
      const sameName = normalizeForMatch(m.name) === normNewName
      if (!sameName) return false
      if (!normNewCity) return true
      const mCity = normalizeForMatch(m.city)
      return !mCity || mCity === normNewCity
    })

    if (localDuplicate) {
      setErrorMsg(
        safeMakerType === 'packaged_brand'
          ? 'This brand is already an option — search again!'
          : 'This parlor is already an option — search again!'
      )
      return
    }

    const { data: dbDuplicate } = await supabase
      .from('makers')
      .select('id, name, city')
      .ilike('name', cleanName)
      .limit(10)

    if (Array.isArray(dbDuplicate) && dbDuplicate.length > 0) {
      const matchedDb = dbDuplicate.find((row) => {
        if (normalizeForMatch(row.name) !== normNewName) return false
        if (!normNewCity) return true
        const rowCity = normalizeForMatch(row.city)
        return !rowCity || rowCity === normNewCity
      })
      if (matchedDb) {
        setMakers((prev) => mergeMakerList(prev, matchedDb))
        setErrorMsg(
          safeMakerType === 'packaged_brand'
            ? 'This brand is already an option — search again!'
            : 'This parlor is already an option — search again!'
        )
        return
      }
    }

    const lookupKey = `${cleanName.toLowerCase()}|${cleanAddress.toLowerCase()}|${cleanCity.toLowerCase()}|${cleanCountry.toLowerCase()}`
    if (
      !isAtHome &&
      safeMakerType !== 'packaged_brand' &&
      !selectedMatchAddress &&
      !hasValidCoords(newMakerCoords?.lat, newMakerCoords?.lng) &&
      (cleanCity || cleanAddress || cleanName.length >= 4) &&
      locationCheckedForKey !== lookupKey
    ) {
      const foundMatches = await runLocationLookup({
        name: cleanName,
        address: cleanAddress,
        city: cleanCity,
        country: cleanCountry,
      })
      if (foundMatches.length > 0) {
        return
      }
    }

    let resolvedCoords =
      !isAtHome &&
      safeMakerType !== 'packaged_brand' &&
      hasValidCoords(newMakerCoords?.lat, newMakerCoords?.lng)
        ? newMakerCoords
        : null

    if (
      !isAtHome &&
      safeMakerType !== 'packaged_brand' &&
      !resolvedCoords &&
      (cleanAddress || cleanCity || cleanCountry)
    ) {
      const geoQuery = [cleanAddress, cleanCity, cleanCountry].filter(Boolean).join(', ')
      resolvedCoords = await resolveCityLevelCoords(geoQuery, cleanCountry)
    }

    const { data, error } = await supabase
      .from('makers')
      .insert({
        name: cleanName,
        type: safeMakerType,
        address: cleanAddress || null,
        city: cleanCity || null,
        country: cleanCountry || null,
        lat: isAtHome || safeMakerType === 'packaged_brand' ? null : (resolvedCoords?.lat ?? null),
        lng: isAtHome || safeMakerType === 'packaged_brand' ? null : (resolvedCoords?.lng ?? null),
        created_by: userId,
      })
      .select()
      .single()

    if (error) {
      setErrorMsg(error.message)
      return
    }

    setMakers((prev) => mergeMakerList(prev, data))
    setSelectedMakerId(data.id)
    setMakerSearchQuery(data.name)
    setShowNewMaker(false)
    setNewMakerName('')
    setNewMakerType(isAtHome ? 'packaged_brand' : 'parlor')
    setNewMakerAddress('')
    setNewMakerCity('')
    setNewMakerCountry('')
    setNewMakerCoords(null)
    setSelectedMatchAddress('')
    setLocationCheckedForKey('')
    setDidYouMeanDismissed(false)
    setParlorMatches([])
    setParlorSearchError('')
    setCitySuggestions([])
    setShowCityDropdown(false)
  }

  async function resolveFlavorId(entry, overrideName = null) {
    const cleanName = (overrideName ?? entry.name).trim()
    const styleToUse = entry.baseStyle || ICE_CREAM_STYLES[0] || 'Traditional Scoop'
    if (!overrideName && entry.selectedFlavorId) {
      return entry.selectedFlavorId
    }

    const { data: existingExact } = await supabase
      .from('flavors')
      .select('id')
      .eq('maker_id', selectedMakerId)
      .ilike('name', cleanName)
      .maybeSingle()

    if (existingExact) {
      return existingExact.id
    }

    const { data: createdFlavor, error: flavorError } = await supabase
      .from('flavors')
      .insert({
        maker_id: selectedMakerId,
        name: cleanName,
        base_style: styleToUse,
        created_by: userId,
      })
      .select()
      .single()

    if (flavorError) throw flavorError
    return createdFlavor.id
  }

  async function getShopLocationCoords(maker) {
    if (isAtHome || !maker || maker.type === 'packaged_brand') {
      return null
    }

    if (hasValidCoords(maker.lat, maker.lng)) {
      return { lat: maker.lat, lng: maker.lng }
    }

    const parlorLat = selectedParlor?.lat
    const parlorLng = selectedParlor?.lng ?? selectedParlor?.lon
    if (hasValidCoords(parlorLat, parlorLng)) {
      return { lat: parlorLat, lng: parlorLng }
    }

    const city = maker?.city || selectedParlor?.city
    const country = maker?.country || selectedParlor?.country
    if (city || country) {
      const cityCoords = await resolveCityLevelCoords(city, country)
      if (cityCoords) {
        if (maker?.id) {
          await supabase
            .from('makers')
            .update({ lat: cityCoords.lat, lng: cityCoords.lng })
            .eq('id', maker.id)
        }
        return cityCoords
      }
    }

    return null
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setErrorMsg('')

    if (!selectedMakerId) {
      setErrorMsg(
        isAtHome
          ? 'Please select or add a Brand, Parlor & Brand, or Homemade.'
          : 'Please select or add the Brand, Parlor, or Homemade maker.'
      )
      return
    }

    const currentMaker = makers.find((m) => m.id === selectedMakerId) || null
    if (isAtHome && currentMaker?.type === 'parlor') {
      setErrorMsg(
        'Parlor-only spots are for visiting parlors. Turn off At Home or choose a Brand, Parlor & Brand, or Homemade.'
      )
      return
    }

    const hasEmptyFlavor = flavors.some((f) => !f.name.trim())
    if (hasEmptyFlavor) {
      setErrorMsg(
        isMultiFlavor
          ? 'Please enter a name for every flavor or remove blank flavor rows.'
          : 'Please enter a flavor name.'
      )
      return
    }

    if (flavors.some((f) => !String(f.baseStyle || '').trim())) {
      setErrorMsg('Please select a style type.')
      return
    }

    if (!String(vessel || '').trim()) {
      setErrorMsg('Please select a vessel.')
      return
    }

    setSaving(true)
    try {
      let photoUrl = null
      if (photoFile) {
        const compressed = await compressScoopImage(photoFile)
        const filePath = `${userId}/${Date.now()}-${compressed.name}`
        const { error: uploadError } = await supabase.storage
          .from('scoop-photos')
          .upload(filePath, compressed)
        if (uploadError) throw uploadError

        const { data: publicUrlData } = supabase.storage
          .from('scoop-photos')
          .getPublicUrl(filePath)
        photoUrl = publicUrlData.publicUrl
      }

      const shopCoords = isAtHome ? null : await getShopLocationCoords(currentMaker)

      const baseCheckInPayload = {
        user_id: userId,
        vessel,
        comment: comment.trim() || null,
        tasting_notes: selectedNotes,
        photo_url: photoUrl,
        is_at_home: isAtHome,
        location_label: isAtHome ? SCOOPD_AT_HOME_LABEL : null,
        checkin_lat: isAtHome ? null : (shopCoords?.lat ?? null),
        checkin_lng: isAtHome ? null : (shopCoords?.lng ?? null),
      }

      let createdCheckInId = null

      if (isMultiFlavor && ratingMode === 'individual') {
        const resolvedItems = []
        for (const entry of flavors) {
          const cleanName = entry.name.trim()
          const safeFlavorRating = sanitizeRating(entry.rating, 4.0)
          const flavorId = await resolveFlavorId(entry, cleanName)
          resolvedItems.push({
            flavor_id: flavorId,
            name: cleanName,
            base_style: entry.baseStyle,
            rating: safeFlavorRating,
          })
        }

        const avgRating =
          resolvedItems.reduce((sum, item) => sum + Number(item.rating || 0), 0) /
          resolvedItems.length
        const snappedAvg = sanitizeRating(avgRating, 4.0)

        const { data: created, error: checkinError } = await supabase
          .from('check_ins')
          .insert({
            ...baseCheckInPayload,
            flavor_id: resolvedItems[0].flavor_id,
            rating: snappedAvg,
            flavor_breakdown: {
              mode: 'individual',
              items: resolvedItems,
            },
          })
          .select('id')
          .single()
        if (checkinError) throw checkinError
        createdCheckInId = created?.id
      } else if (isMultiFlavor && ratingMode === 'combo') {
        const comboName = flavors.map((f) => f.name.trim()).join(' + ')
        const flavorId = await resolveFlavorId(flavors[0], comboName)
        const safeComboRating = sanitizeRating(comboRating, 4.0)

        const { data: created, error: checkinError } = await supabase
          .from('check_ins')
          .insert({
            ...baseCheckInPayload,
            flavor_id: flavorId,
            rating: safeComboRating,
            flavor_breakdown: {
              mode: 'combo',
              items: [
                {
                  flavor_id: flavorId,
                  name: comboName,
                  base_style: flavors[0].baseStyle,
                  rating: safeComboRating,
                },
              ],
            },
          })
          .select('id')
          .single()
        if (checkinError) throw checkinError
        createdCheckInId = created?.id
      } else {
        const singleName = flavors[0].name.trim()
        const flavorId = await resolveFlavorId(flavors[0], singleName)
        const safeSingleRating = sanitizeRating(flavors[0].rating, 4.0)

        const { data: created, error: checkinError } = await supabase
          .from('check_ins')
          .insert({
            ...baseCheckInPayload,
            flavor_id: flavorId,
            rating: safeSingleRating,
            flavor_breakdown: {
              mode: 'single',
              items: [
                {
                  flavor_id: flavorId,
                  name: singleName,
                  base_style: flavors[0].baseStyle,
                  rating: safeSingleRating,
                },
              ],
            },
          })
          .select('id')
          .single()
        if (checkinError) throw checkinError
        createdCheckInId = created?.id
      }

      if (createdCheckInId && selectedTaggedUsers.length > 0) {
        const { error: tagErr } = await supabase.from('check_in_tags').insert(
          selectedTaggedUsers.map((u) => ({
            checkin_id: createdCheckInId,
            tagged_user_id: u.id,
          }))
        )
        if (tagErr) throw tagErr
      }

      onSaved()
      onClose()
    } catch (err) {
      setErrorMsg(err.message)
    } finally {
      setSaving(false)
    }
  }

  const safeNearbyParlors = Array.isArray(nearbyParlors) ? nearbyParlors : []
  const activeMaker = makers.find((m) => m.id === selectedMakerId)
  const isHomemadeSelected =
    activeMaker?.name?.trim().toLowerCase() === HOMEMADE_MAKER_NAME.toLowerCase()
  const activeMakerAddress = isAtHome ? '' : formatStoreAddress(activeMaker)

  return (
    <div className="fixed inset-0 z-[1200] isolate bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="relative z-10 bg-white w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <h2 className="text-lg font-extrabold text-gray-900">Log a Scoop</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200/80 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                <Home className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>{SCOOPD_AT_HOME_LABEL}</span>
              </p>
              <p className="text-[11px] text-amber-900/80 mt-0.5">
                {isAtHome
                  ? 'No location pin saved. Pick a store-bought brand, Parlor & Brand, or Homemade.'
                  : 'Having a pint or takeaway at home? Turn this ON to skip location pins.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isAtHome}
              onClick={() => {
                const next = !isAtHome
                setIsAtHome(next)
                if (next) {
                  setShowNearbyPicker(false)
                  setParlorMatches([])
                  setParlorSearchError('')
                  setShowCityDropdown(false)
                  setNewMakerAddress('')
                  setNewMakerCity('')
                  setNewMakerCountry('')
                  setNewMakerCoords(null)
                  setSelectedMatchAddress('')
                  if (newMakerType === 'parlor') {
                    setNewMakerType('packaged_brand')
                  }
                  const currentSelected = makers.find((m) => m.id === selectedMakerId)
                  if (currentSelected?.type === 'parlor') {
                    setSelectedMakerId('')
                    setMakerSearchQuery('')
                  }
                  if (!vessel || vessel === VESSELS[0]) {
                    setVessel(getDefaultAtHomeVessel())
                  }
                } else {
                  if (vessel === getDefaultAtHomeVessel() && VESSELS[0]) {
                    setVessel(VESSELS[0])
                  }
                }
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition shrink-0 ${
                isAtHome
                  ? 'bg-pink-500 text-white border-pink-500 shadow-2xs'
                  : 'bg-white text-gray-700 border-amber-300 hover:bg-amber-100/60'
              }`}
            >
              {isAtHome ? 'At Home: ON' : 'At Home: OFF'}
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
              <label className="text-xs font-semibold text-gray-700">
                {isAtHome
                  ? 'Brand or Maker (Store-bought brand or DIY Homemade)'
                  : 'Made By (Brand, Parlor, or Homemade)'}
              </label>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={selectingHomemade}
                  onClick={handleSelectHomemade}
                  title="Only for ice cream you made yourself"
                  className="px-2.5 py-1 rounded-full bg-gray-50 border border-gray-200 text-[11px] font-bold text-gray-700 hover:bg-gray-100 flex items-center gap-1 transition disabled:opacity-50"
                >
                  {selectingHomemade ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <ChefHat className="w-3 h-3 text-pink-600" />
                  )}
                  <span>{HOMEMADE_MAKER_NAME} (DIY)</span>
                </button>
                {!isAtHome && (
                  <button
                    type="button"
                    onClick={handleFindNearMe}
                    className="px-2.5 py-1 rounded-full bg-pink-50 border border-pink-200 text-[11px] font-bold text-pink-700 hover:bg-pink-100 flex items-center gap-1 transition"
                  >
                    <Navigation className="w-3 h-3" />
                    <span>{showNearbyPicker ? 'Hide Nearby' : 'Find Near Me'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (showNewMaker) {
                      setShowNewMaker(false)
                    } else {
                      handleStartNewMakerWithName(makerSearchQuery)
                    }
                  }}
                  className="text-xs font-semibold text-pink-600 flex items-center gap-0.5"
                >
                  <Plus className="w-3.5 h-3.5" /> {showNewMaker ? 'Cancel' : 'Add New'}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-gray-500 mb-1.5">
              <strong>Homemade (DIY)</strong> is only for ice cream you made yourself. For store-bought pints or brands (like Oatly, Ben &amp; Jerry&apos;s, or Humphry Slocombe), search or add the brand.
            </p>

            {!isAtHome && showNearbyPicker && (
              <div className="mb-2.5 p-3 rounded-2xl bg-pink-50/70 border border-pink-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold text-pink-900">
                    Scoops Near You
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowNearbyPicker(false)}
                    className="text-[11px] font-semibold text-gray-500 hover:text-gray-700"
                  >
                    Close
                  </button>
                </div>

                {loadingNearby ? (
                  <div className="py-3 flex items-center justify-center gap-2 text-xs text-pink-700">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Scanning parlors near your GPS...</span>
                  </div>
                ) : nearbyError ? (
                  <p className="text-xs text-red-600">{nearbyError}</p>
                ) : (
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
                    {safeNearbyParlors.slice(0, 12).map((spot) => {
                      const alreadySaved = makers.some(
                        (m) => m.name.trim().toLowerCase() === spot.name.trim().toLowerCase()
                      )
                      return (
                        <button
                          key={spot.id}
                          type="button"
                          disabled={selectingSpotId === spot.id}
                          onClick={() => handlePickNearbyParlor(spot)}
                          className="w-full text-left p-2.5 rounded-xl bg-white border border-pink-100 hover:border-pink-300 hover:bg-pink-50/50 transition flex items-center justify-between gap-2 disabled:opacity-50"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-gray-900 truncate">{spot.name}</p>
                            <p className="text-[11px] text-gray-500 truncate">{spot.address}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <span className="block text-[11px] font-extrabold text-pink-600">
                              {formatDistance(spot.distanceMeters)}
                            </span>
                            <span className="text-[10px] font-semibold text-gray-400">
                              {selectingSpotId === spot.id
                                ? 'Selecting...'
                                : alreadySaved
                                  ? 'Select'
                                  : '+ Add & Select'}
                            </span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {showNewMaker ? (
              <div className="p-3 rounded-2xl bg-pink-50/60 border border-pink-100 space-y-2.5">
                {isAtHome && (
                  <p className="text-[11px] font-semibold text-pink-800">
                    At-home entries can only be saved as a Packaged Brand or Parlor &amp; Brand.
                  </p>
                )}

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder={
                      isAtHome
                        ? "Brand name (e.g., Oatly, Ben & Jerry's, Jeni's)"
                        : "Brand or parlor name (e.g., Humphry Slocombe, Jeni's)"
                    }
                    value={newMakerName}
                    onChange={(e) => {
                      setNewMakerName(e.target.value)
                      setNewMakerCoords(null)
                      setSelectedMatchAddress('')
                      setLocationCheckedForKey('')
                      setDidYouMeanDismissed(false)
                    }}
                    className="flex-1 px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm"
                  />
                  {!isAtHome && newMakerType !== 'packaged_brand' && (
                    <button
                      type="button"
                      disabled={searchingParlor}
                      onClick={handleSearchMatchingParlor}
                      className="px-3 py-2 rounded-xl bg-white border border-pink-200 hover:bg-pink-50 text-pink-700 text-xs font-bold flex items-center gap-1 shrink-0 disabled:opacity-50"
                    >
                      {searchingParlor ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                      <span>Find Location</span>
                    </button>
                  )}
                </div>

                {!didYouMeanDismissed && newMakerDidYouMean.length > 0 && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
                        <Sparkles className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>Did you mean a saved maker?</span>
                      </p>
                      <button
                        type="button"
                        onClick={() => setDidYouMeanDismissed(true)}
                        className="px-2 py-0.5 rounded-full bg-white border border-amber-300 hover:bg-amber-100 text-[10px] font-extrabold text-amber-900 transition shrink-0"
                      >
                        I got it right!
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {newMakerDidYouMean.map((sug) => {
                        const loc = [sug.city, sug.country].filter(Boolean).join(', ')
                        return (
                          <button
                            key={sug.id}
                            type="button"
                            onClick={() => handleSelectExistingMaker(sug)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-xs font-bold text-gray-900 transition"
                          >
                            {sug.name}
                            {loc ? ` (${loc})` : ''}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {!isAtHome && newMakerType !== 'packaged_brand' && parlorSearchError && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    {parlorSearchError}
                  </p>
                )}

                {!isAtHome && newMakerType !== 'packaged_brand' && parlorMatches.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/50 divide-y divide-amber-100 max-h-48 overflow-y-auto">
                    <div className="px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wide text-amber-900 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-amber-700" />
                      <span>Did you mean one of these places?</span>
                    </div>
                    {parlorMatches.map((match) => (
                      <button
                        key={match.id}
                        type="button"
                        onClick={() => handleApplyParlorMatch(match)}
                        className="w-full text-left px-3 py-2 bg-white hover:bg-pink-50/60 transition flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-gray-900 truncate">{match.name}</p>
                          <p className="text-[11px] text-gray-600 truncate">{match.previewText}</p>
                        </div>
                        <span className="text-[10px] font-bold text-pink-600 shrink-0 pt-0.5">
                          {match.sourceLabel}
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {!isAtHome && newMakerType !== 'packaged_brand' && (
                  <input
                    type="text"
                    placeholder="Street address (Optional for packaged brands)"
                    value={newMakerAddress}
                    onChange={(e) => {
                      setNewMakerAddress(e.target.value)
                      setSelectedMatchAddress('')
                      setLocationCheckedForKey('')
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                  />
                )}

                <div
                  className={
                    isAtHome || newMakerType === 'packaged_brand'
                      ? 'grid grid-cols-1 gap-2'
                      : 'grid grid-cols-3 gap-2'
                  }
                >
                  <select
                    value={newMakerType}
                    onChange={(e) => {
                      const nextType = e.target.value
                      setNewMakerType(nextType)
                      if (nextType === 'packaged_brand') {
                        setNewMakerCoords(null)
                        setSelectedMatchAddress('')
                        setParlorMatches([])
                      }
                    }}
                    className="px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                  >
                    {!isAtHome && <option value="parlor">Parlor</option>}
                    <option value="packaged_brand">Packaged Brand</option>
                    <option value="both">Parlor &amp; Brand</option>
                  </select>

                  {!isAtHome && newMakerType !== 'packaged_brand' && (
                    <>
                      <div ref={cityDropdownRef} className="relative">
                        <input
                          type="text"
                          placeholder="City"
                          value={newMakerCity}
                          onFocus={() => setShowCityDropdown(true)}
                          onChange={(e) => {
                            setNewMakerCity(e.target.value)
                            setNewMakerCoords(null)
                            setSelectedMatchAddress('')
                            setLocationCheckedForKey('')
                            setShowCityDropdown(true)
                          }}
                          className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                        />

                        {showCityDropdown &&
                          (loadingCitySuggestions || citySuggestions.length > 0) && (
                            <div className="absolute left-0 right-0 sm:w-64 z-30 mt-1 max-h-44 overflow-y-auto rounded-xl border border-pink-200 bg-white shadow-lg py-1 text-xs">
                              {loadingCitySuggestions && citySuggestions.length === 0 ? (
                                <div className="px-3 py-2 text-[11px] text-gray-500 flex items-center gap-1.5">
                                  <Loader2 className="w-3 h-3 animate-spin text-pink-500" />
                                  <span>Finding cities...</span>
                                </div>
                              ) : (
                                citySuggestions.map((sug) => (
                                  <button
                                    key={sug.id}
                                    type="button"
                                    onClick={() => {
                                      setNewMakerCity(sug.city)
                                      if (sug.country) {
                                        setNewMakerCountry(sug.country)
                                      }
                                      setSelectedMatchAddress('')
                                      setLocationCheckedForKey('')
                                      if (hasValidCoords(sug.lat, sug.lng)) {
                                        setNewMakerCoords({ lat: sug.lat, lng: sug.lng })
                                      }
                                      setShowCityDropdown(false)
                                    }}
                                    className="w-full text-left px-3 py-1.5 hover:bg-pink-50 transition"
                                  >
                                    <p className="font-bold text-gray-900 truncate">{sug.city}</p>
                                    {sug.country && (
                                      <p className="text-[10px] text-gray-500 truncate">
                                        {sug.country}
                                      </p>
                                    )}
                                  </button>
                                ))
                              )}
                            </div>
                          )}
                      </div>

                      <input
                        type="text"
                        placeholder="Country"
                        value={newMakerCountry}
                        onChange={(e) => {
                          setNewMakerCountry(e.target.value)
                          setNewMakerCoords(null)
                          setSelectedMatchAddress('')
                          setLocationCheckedForKey('')
                        }}
                        className="px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                      />
                    </>
                  )}
                </div>

                {!isAtHome && newMakerType !== 'packaged_brand' && (selectedMatchAddress || newMakerCoords) && (
                  <div className="text-[11px] font-semibold text-emerald-700 space-y-0.5">
                    {selectedMatchAddress && (
                      <p className="truncate">Selected: {selectedMatchAddress}</p>
                    )}
                    {newMakerCoords && (
                      <p>
                        Coordinates locked: {newMakerCoords.lat.toFixed(4)},{' '}
                        {newMakerCoords.lng.toFixed(4)}
                      </p>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  disabled={searchingParlor}
                  onClick={handleCreateMaker}
                  className="w-full py-2 rounded-xl bg-pink-500 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {searchingParlor ? 'Checking Location...' : 'Save Brand / Parlor'}
                </button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div ref={makerComboboxRef} className="relative">
                  <div className="relative">
                    <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={makerSearchQuery}
                      placeholder={
                        isAtHome
                          ? 'Search saved brands or Homemade...'
                          : 'Search saved parlors, brands, cities, or addresses...'
                      }
                      onFocus={() => setShowMakerDropdown(true)}
                      onChange={(e) => {
                        const val = e.target.value
                        setMakerSearchQuery(val)
                        setDidYouMeanDismissed(false)
                        setShowMakerDropdown(true)
                        if (!val.trim()) {
                          setSelectedMakerId('')
                        } else {
                          const exact = filteredMakers.find(
                            (m) => m.name.trim().toLowerCase() === val.trim().toLowerCase()
                          )
                          if (exact) {
                            setSelectedMakerId(exact.id)
                          }
                        }
                      }}
                      className="w-full pl-9 pr-14 py-2.5 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pink-400"
                    />
                    <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                      {makerSearchQuery && (
                        <button
                          type="button"
                          title="Clear search"
                          onClick={() => {
                            setMakerSearchQuery('')
                            setSelectedMakerId('')
                            setDidYouMeanDismissed(false)
                            setShowMakerDropdown(true)
                          }}
                          className="p-1 text-gray-400 hover:text-gray-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setShowMakerDropdown((prev) => !prev)}
                        className="p-1 text-gray-400 hover:text-gray-600"
                      >
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {showMakerDropdown && (
                    <div className="absolute left-0 right-0 z-30 mt-1 max-h-60 overflow-y-auto rounded-2xl border border-pink-200 bg-white shadow-xl divide-y divide-pink-50 text-xs">
                      {!didYouMeanDismissed && searchDidYouMeanMakers.length > 0 && (
                        <div className="px-3.5 py-2 bg-amber-50/90 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
                              <Sparkles className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                              <span>Did you mean?</span>
                            </p>
                            <button
                              type="button"
                              onClick={() => setDidYouMeanDismissed(true)}
                              className="px-2 py-0.5 rounded-full bg-white border border-amber-300 hover:bg-amber-100 text-[10px] font-extrabold text-amber-900 transition shrink-0"
                            >
                              I got it right!
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {searchDidYouMeanMakers.map((sug) => {
                              const loc = [sug.city, sug.country].filter(Boolean).join(', ')
                              return (
                                <button
                                  key={sug.id}
                                  type="button"
                                  onClick={() => handleSelectExistingMaker(sug)}
                                  className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-xs font-bold text-gray-900 transition"
                                >
                                  {sug.name}
                                  {loc ? ` • ${loc}` : ''}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      {filteredMakers.length > 0 ? (
                        filteredMakers.map((m) => {
                          const isSelected = m.id === selectedMakerId
                          const typeLabel = formatMakerTypeLabel(m.type)
                          const storeAddr = isAtHome ? '' : formatStoreAddress(m)
                          const scoopCount = makerScoopCounts[m.id] || 0

                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => handleSelectExistingMaker(m)}
                              className={`w-full text-left px-3.5 py-2.5 hover:bg-pink-50/70 transition flex items-start justify-between gap-2 ${
                                isSelected ? 'bg-pink-50/60' : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-extrabold text-gray-900 truncate">
                                    {m.name}
                                  </span>
                                  <span className="px-1.5 py-0.2 rounded-full bg-gray-100 text-[10px] font-bold text-gray-600 shrink-0">
                                    {typeLabel}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-extrabold text-pink-700 shrink-0">
                                    🍦 {scoopCount} {scoopCount === 1 ? 'scoop' : 'scoops'}
                                  </span>
                                </div>
                                {storeAddr && (
                                  <p className="text-[11px] text-gray-500 truncate mt-0.5">
                                    {storeAddr}
                                  </p>
                                )}
                              </div>
                              {isSelected && (
                                <Check className="w-4 h-4 text-pink-600 shrink-0 mt-0.5" />
                              )}
                            </button>
                          )
                        })
                      ) : (
                        <div className="px-3.5 py-3 text-gray-500">
                          No saved {isAtHome ? 'brands' : 'locations'} matching &ldquo;
                          {makerSearchQuery.trim()}&rdquo;.
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => handleStartNewMakerWithName(makerSearchQuery)}
                        className="w-full text-left px-3.5 py-2.5 bg-pink-50/40 hover:bg-pink-50 text-pink-700 font-bold flex items-center gap-1.5 transition"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {makerSearchQuery.trim()
                            ? isAtHome
                              ? `Add "${makerSearchQuery.trim()}" as a new Brand`
                              : `Add "${makerSearchQuery.trim()}" as a new Brand or Parlor`
                            : isAtHome
                              ? 'Add a new Brand'
                              : 'Add a new Brand or Parlor'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                {activeMaker && isHomemadeSelected && (
                  <p className="text-[11px] text-amber-800 bg-amber-50/70 border border-amber-200/80 rounded-xl px-2.5 py-1.5">
                    <strong>Homemade</strong> is for ice cream you made yourself. If this was bought at a store, add or select that brand instead.
                  </p>
                )}

                {activeMaker && !isAtHome && activeMakerAddress && (
                  <div className="px-2.5 py-1.5 rounded-xl bg-gray-50 border border-gray-100 flex items-center justify-between gap-2 text-[11px] text-gray-600">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-pink-500 shrink-0" />
                      <span className="truncate">{activeMakerAddress}</span>
                    </div>
                    <span className="text-[10px] font-bold text-pink-600 shrink-0">
                      🍦 {makerScoopCounts[activeMaker.id] || 0}{' '}
                      {(makerScoopCounts[activeMaker.id] || 0) === 1 ? 'scoop' : 'scoops'}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {isMultiFlavor && (
            <div className="p-3 rounded-2xl bg-pink-50/70 border border-pink-100 space-y-2">
              <p className="text-xs font-bold text-gray-800">How do you want to rate these flavors?</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRatingMode('combo')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${
                    ratingMode === 'combo'
                      ? 'bg-pink-500 text-white border-pink-500 shadow-xs'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-pink-50'
                  }`}
                >
                  Rate as a Combo
                </button>
                <button
                  type="button"
                  onClick={() => setRatingMode('individual')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${
                    ratingMode === 'individual'
                      ? 'bg-pink-500 text-white border-pink-500 shadow-xs'
                      : 'bg-white text-gray-700 border-gray-200 hover:bg-pink-50'
                  }`}
                >
                  Rate Individually
                </button>
              </div>
              <p className="text-[11px] text-gray-500">
                {ratingMode === 'combo'
                  ? 'Logs one card with a single combined combo flavor.'
                  : `Logs one card with each flavor rated individually; card average is ${individualAvgRating?.toFixed(2)}★ (saved as ${snappedIndividualAvgRating?.toFixed(1)} / 5.0).`}
              </p>
            </div>
          )}

          <div className="space-y-3">
            {flavors.map((entry, idx) => (
              <div
                key={entry.id}
                className={
                  isMultiFlavor
                    ? 'p-3 rounded-2xl border border-gray-200 bg-gray-50/50 space-y-2.5'
                    : 'space-y-2'
                }
              >
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-gray-700">
                    {isMultiFlavor ? `Flavor #${idx + 1}` : 'Flavor Name'}
                  </label>
                  {isMultiFlavor && (
                    <button
                      type="button"
                      onClick={() => handleRemoveFlavor(entry.id)}
                      className="text-xs font-semibold text-gray-400 hover:text-red-600 flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Remove
                    </button>
                  )}
                </div>

                <div className={isMultiFlavor && ratingMode === 'individual' ? 'grid grid-cols-1 sm:grid-cols-3 gap-2' : ''}>
                  <input
                    type="text"
                    required
                    placeholder={
                      isMultiFlavor
                        ? `Flavor #${idx + 1} (e.g., Honey Lavender)`
                        : 'e.g., Honey Lavender, Mint Chip'
                    }
                    value={entry.name}
                    onChange={(e) =>
                      updateFlavorEntry(entry.id, {
                        name: e.target.value,
                        selectedFlavorId: null,
                      })
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl border border-gray-200 bg-white text-sm ${
                      isMultiFlavor && ratingMode === 'individual' ? 'sm:col-span-2' : ''
                    }`}
                  />

                  {isMultiFlavor && ratingMode === 'individual' && (
                    <select
                      required
                      value={entry.baseStyle}
                      onChange={(e) =>
                        updateFlavorEntry(entry.id, { baseStyle: e.target.value })
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-200 text-xs bg-white"
                    >
                      {ICE_CREAM_STYLES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {entry.similarFlavors.length > 0 && !entry.selectedFlavorId && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200">
                    <p className="text-[11px] font-semibold text-amber-800 flex items-center gap-1 mb-1.5">
                      <Sparkles className="w-3.5 h-3.5" /> Did you mean an existing flavor?
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {entry.similarFlavors.map((sim) => (
                        <button
                          key={sim.id}
                          type="button"
                          onClick={() =>
                            updateFlavorEntry(entry.id, {
                              name: sim.name,
                              baseStyle: sim.base_style || ICE_CREAM_STYLES[0] || '',
                              selectedFlavorId: sim.id,
                              similarFlavors: [],
                            })
                          }
                          className="px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-xs font-medium text-gray-800 hover:bg-amber-100"
                        >
                          {sim.name} {sim.avg_rating ? `(${sim.avg_rating}★)` : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {isMultiFlavor && ratingMode === 'individual' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-semibold text-gray-600">
                        Rating for {entry.name.trim() || `Flavor #${idx + 1}`}
                      </span>
                      <span className="text-xs font-extrabold text-pink-600">
                        {sanitizeRating(entry.rating, 4.0).toFixed(1)} / 5.0 🍦
                      </span>
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {RATING_VALUES.map((val) => {
                        const active = sanitizeRating(entry.rating, 4.0) === val
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => updateFlavorEntry(entry.id, { rating: val })}
                            className={`py-1.5 rounded-xl text-xs font-bold border transition ${
                              active
                                ? 'bg-pink-500 text-white border-pink-500 shadow-xs'
                                : 'bg-white text-gray-700 border-gray-200 hover:bg-pink-50'
                            }`}
                          >
                            {val.toFixed(1)}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            ))}

            <button
              type="button"
              onClick={handleAddFlavor}
              className="w-full py-2 rounded-xl border border-dashed border-pink-300 bg-pink-50/40 hover:bg-pink-50 text-pink-700 text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5" /> Add Another Flavor
            </button>
          </div>

          {(!isMultiFlavor || ratingMode === 'combo') && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-gray-700">
                  {isMultiFlavor ? 'Combo Rating (Required)' : 'Rating (Required)'}
                </label>
                <span className="text-sm font-extrabold text-pink-600">
                  {sanitizeRating(isMultiFlavor ? comboRating : flavors[0].rating, 4.0).toFixed(1)} / 5.0 🍦
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {RATING_VALUES.map((val) => {
                  const active =
                    sanitizeRating(isMultiFlavor ? comboRating : flavors[0].rating, 4.0) === val
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        if (isMultiFlavor) {
                          setComboRating(val)
                        } else {
                          updateFlavorEntry(flavors[0].id, { rating: val })
                        }
                      }}
                      className={`py-2 rounded-xl text-xs font-bold border transition ${
                        active
                          ? 'bg-pink-500 text-white border-pink-500 shadow-xs'
                          : 'bg-white text-gray-700 border-gray-200 hover:bg-pink-50'
                      }`}
                    >
                      {val.toFixed(1)}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Tag Mutual Friends */}
          <div ref={tagComboboxRef} className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
              <UserPlus className="w-3.5 h-3.5 text-pink-500" />
              <span>Tag Friends (Mutual Follows)</span>
            </label>
            {selectedTaggedUsers.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {selectedTaggedUsers.map((u) => {
                  const label = getUserDisplayName(u)
                  return (
                    <span
                      key={u.id}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-pink-50 border border-pink-200 text-xs font-bold text-pink-700"
                    >
                      <span>{label}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedTaggedUsers((prev) => prev.filter((item) => item.id !== u.id))
                        }
                        aria-label={`Remove ${label}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )
                })}
              </div>
            )}
            <div className="relative">
              <input
                type="text"
                value={tagQuery}
                onFocus={() => setShowTagDropdown(true)}
                onChange={(e) => {
                  setTagQuery(e.target.value)
                  setShowTagDropdown(true)
                }}
                placeholder="Search mutual followers to tag..."
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-pink-400"
              />
              {showTagDropdown && (
                <div className="absolute left-0 right-0 z-30 mt-1 max-h-36 overflow-y-auto rounded-xl border border-pink-200 bg-white shadow-lg divide-y divide-pink-50 text-xs">
                  {filteredTagCandidates.length > 0 ? (
                    filteredTagCandidates.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setSelectedTaggedUsers((prev) => [...prev, u])
                          setTagQuery('')
                          setShowTagDropdown(false)
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-pink-50 font-semibold text-gray-800 flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{getUserDisplayName(u)}</span>
                        {u.username && (
                          <span className="text-[11px] text-gray-400 shrink-0">
                            @{u.username}
                          </span>
                        )}
                      </button>
                    ))
                  ) : (
                    <div className="px-3 py-2 text-gray-400">
                      {mutualCandidates.length === 0
                        ? 'No mutual followers yet.'
                        : 'No matching mutual followers.'}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Style (Required)
              </label>
              <select
                required
                value={flavors[0].baseStyle}
                onChange={(e) => updateFlavorEntry(flavors[0].id, { baseStyle: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
              >
                {ICE_CREAM_STYLES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Vessel (Required)
              </label>
              <select
                required
                value={vessel}
                onChange={(e) => setVessel(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
              >
                {VESSELS.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1.5">
              Tasting Notes (Optional)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {Array.from(new Set([...DEFAULT_TASTING_NOTES, ...selectedNotes])).map((note) => {
                const active = selectedNotes.includes(note)
                return (
                  <button
                    key={note}
                    type="button"
                    onClick={() => toggleNote(note)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                      active
                        ? 'bg-amber-400/30 border-amber-500 text-amber-950 font-semibold'
                        : 'bg-gray-50 border-gray-200 text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {note}
                  </button>
                )
              })}
            </div>
            <div className="flex gap-2 mt-2">
              <input
                type="text"
                placeholder="Add custom tasting note..."
                value={customNote}
                onChange={(e) => setCustomNote(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddCustomNote(e)
                }}
                className="flex-1 px-3 py-1.5 rounded-xl border border-gray-200 text-xs"
              />
              <button
                type="button"
                onClick={handleAddCustomNote}
                className="px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-semibold text-gray-700"
              >
                + Add
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Comment (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="How did it taste?"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-gray-300 text-xs font-semibold text-gray-700 cursor-pointer hover:bg-gray-50">
              <Camera className="w-4 h-4 text-pink-500" />
              <span>{photoFile ? photoFile.name : 'Add Photo (Optional)'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
              />
            </label>

            <span className="text-[11px] text-gray-400 flex items-center gap-1 max-w-[50%]">
              {isAtHome ? (
                <>
                  <Home className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                  <span className="truncate">{SCOOPD_AT_HOME_LABEL}</span>
                </>
              ) : (
                <>
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{activeMakerAddress || 'At-home / brand log'}</span>
                </>
              )}
            </span>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 text-white font-bold text-sm shadow-sm transition disabled:opacity-50"
          >
            {saving ? 'Saving Scoop...' : 'Post Scoop! 🍦'}
          </button>
        </form>
      </div>
    </div>
  )
}