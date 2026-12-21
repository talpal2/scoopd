import { useEffect, useMemo, useRef, useState } from 'react'
import { Home, MapPin, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { compressScoopImage } from '../lib/imageUtils'
import {
  geocodeLocationQuery,
  searchNearbyParlors,
  suggestParlorLocations,
} from '../lib/parlorSearch'
import { ICE_CREAM_STYLES, VESSELS } from '../constants/iceCreamOptions'
import { loadMutualFollowers, syncCheckInTags } from '../lib/checkinTags'
import {
  buildAddressPreview,
  extractStreetAddress,
  findDidYouMeanMakers,
  isSameMakerLocation,
} from '../lib/makerMatching'
import {
  filterCatalogAgainstMakers,
  findCatalogBrandMatches,
  normalizeBrandKey,
  resolveCatalogBrandToMaker,
} from '../lib/brandMatching'
import {
  AcquisitionChannelControls,
  FriendTagPicker,
  HOMEMADE_MAKER_NAME,
  MakerCombobox,
  MakerToolbar,
  ModalShell,
  NearbyParlorsPicker,
  NewMakerForm,
  PhotoUploadRow,
  RatingSlider,
  SCOOPD_AT_HOME_LABEL,
  TastingNotesPicker,
  deriveAcquisitionChannel,
  formatAcquisitionChannelLabel,
  formatMakerTypeLabel,
  formatStoreAddress,
  getDefaultAtHomeVessel,
  hasValidCoords,
  isCheckInAtHome,
  parseCityAndCountry,
  sanitizeRating,
} from './ScoopModalShared'

export {
  SCOOPD_AT_HOME_LABEL,
  HOMEMADE_MAKER_NAME,
  isCheckInAtHome,
  formatStoreAddress,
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
  const [previousNonHomemadeMakerId, setPreviousNonHomemadeMakerId] = useState('')
  const [makerSearchQuery, setMakerSearchQuery] = useState('')
  const [showMakerDropdown, setShowMakerDropdown] = useState(false)
  const [resolvingBrand, setResolvingBrand] = useState(false)

  const [isAtHome, setIsAtHome] = useState(initialAtHome)
  const [acquisitionChannel, setAcquisitionChannel] = useState(() =>
    initialAtHome ? 'retail' : 'in_shop'
  )
  const [sourceMakerId, setSourceMakerId] = useState('')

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

  const [mutualCandidates, setMutualCandidates] = useState([])
  const [selectedTaggedUsers, setSelectedTaggedUsers] = useState([])

  const [flavors, setFlavors] = useState(() => [createFlavorEntry()])
  const [ratingMode, setRatingMode] = useState('combo')
  const [comboRating, setComboRating] = useState(4.0)

  const [vessel, setVessel] = useState(() =>
    initialAtHome ? getDefaultAtHomeVessel() : VESSELS[0] || ''
  )
  const [selectedNotes, setSelectedNotes] = useState([])
  const [comment, setComment] = useState('')
  const [photoFile, setPhotoFile] = useState(null)
  const [gpsCoords, setGpsCoords] = useState(null)

  const [creatingMaker, setCreatingMaker] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const creatingMakerRef = useRef(new Set())
  const initializedRef = useRef(false)
  const cityDropdownRef = useRef(null)
  const formRef = useRef(null)

  const isMultiFlavor = flavors.length > 1
  const targetMakerName = (
    selectedParlor?.name ||
    initialMakerName ||
    ''
  ).trim()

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
      if (
        cityDropdownRef.current &&
        !cityDropdownRef.current.contains(e.target)
      ) {
        setShowCityDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  useEffect(() => {
    let active = true
    loadMutualFollowers(userId)
      .then((profiles) => {
        if (active && profiles.length > 0) setMutualCandidates(profiles)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [userId])

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => {}
      )
    }
  }, [])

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

  const catalogSuggestions = useMemo(() => {
    const trimmedQuery = makerSearchQuery.trim()
    if (!isAtHome && !trimmedQuery) return []
    const dedupedCatalog = filterCatalogAgainstMakers(undefined, makers)
    return findCatalogBrandMatches(trimmedQuery, dedupedCatalog, 6)
  }, [isAtHome, makers, makerSearchQuery])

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

  function mergeMakerList(prev, incoming) {
    if (!incoming?.id) return prev
    const filtered = prev.filter((m) => m.id !== incoming.id)
    return [...filtered, incoming].sort((a, b) => a.name.localeCompare(b.name))
  }

  function findParentBrandId(makerName, currentMakers = makers) {
    const key = normalizeBrandKey(makerName)
    if (!key) return null
    const parent = currentMakers.find(
      (m) =>
        normalizeBrandKey(m.name) === key &&
        !m.parent_maker_id &&
        !m.address &&
        !m.city
    )
    return parent?.id || null
  }

  function handleToggleAtHome() {
    const next = !isAtHome
    setIsAtHome(next)
    if (next) {
      setShowNearbyPicker(false)
      setNearbyError('')
      setLoadingNearby(false)

      const currentSelected = makers.find((m) => m.id === selectedMakerId)
      const isHomemade =
        currentSelected?.name?.trim().toLowerCase() ===
        HOMEMADE_MAKER_NAME.toLowerCase()
      setAcquisitionChannel(
        deriveAcquisitionChannel({
          isAtHome: true,
          isHomemade,
          hasSourceParlor: Boolean(sourceMakerId),
        })
      )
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
      if (currentSelected?.type === 'parlor') {
        setSelectedMakerId('')
        setMakerSearchQuery('')
      }
      if (!vessel || vessel === VESSELS[0]) {
        setVessel(getDefaultAtHomeVessel())
      }
    } else {
      setAcquisitionChannel('in_shop')
      setSourceMakerId('')
      const currentSelected = makers.find((m) => m.id === selectedMakerId)
      if (
        currentSelected?.name?.trim().toLowerCase() ===
        HOMEMADE_MAKER_NAME.toLowerCase()
      ) {
        const restore = makers.find((m) => m.id === previousNonHomemadeMakerId)
        if (restore) {
          setSelectedMakerId(restore.id)
          setMakerSearchQuery(restore.name)
        } else {
          setSelectedMakerId('')
          setMakerSearchQuery('')
        }
      }
      if (vessel === getDefaultAtHomeVessel() && VESSELS[0]) {
        setVessel(VESSELS[0])
      }
    }
  }

  function handleSelectExistingMaker(maker) {
    setSelectedMakerId(maker.id)
    if (maker.id === sourceMakerId) setSourceMakerId('')
    const isHomemade =
      maker.name?.trim().toLowerCase() === HOMEMADE_MAKER_NAME.toLowerCase()
    if (!isHomemade) {
      setPreviousNonHomemadeMakerId(maker.id)
    }
    setAcquisitionChannel(
      deriveAcquisitionChannel({
        isAtHome,
        isHomemade,
        hasSourceParlor:
          acquisitionChannel === 'parlor_takehome' && Boolean(sourceMakerId),
      })
    )
    setMakerSearchQuery(maker.name)
    setDidYouMeanDismissed(false)
    setShowMakerDropdown(false)
    setShowNewMaker(false)
    setShowNearbyPicker(false)
  }

  async function handleSelectCatalogBrand(entry) {
    setErrorMsg('')
    setResolvingBrand(true)
    try {
      const { maker } = await resolveCatalogBrandToMaker({
        entry,
        makers,
        supabase,
        userId,
      })
      setMakers((prev) => mergeMakerList(prev, maker))
      handleSelectExistingMaker(maker)
    } catch (err) {
      setErrorMsg(err.message || 'Could not select that brand.')
    } finally {
      setResolvingBrand(false)
    }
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

  async function handleToggleHomemade() {
    setErrorMsg('')
    setShowNewMaker(false)
    setShowNearbyPicker(false)
    setShowMakerDropdown(false)

    const currentMaker = makers.find((m) => m.id === selectedMakerId)
    const alreadyHomemade =
      currentMaker?.name?.trim().toLowerCase() ===
      HOMEMADE_MAKER_NAME.toLowerCase()

    if (alreadyHomemade) {
      setSourceMakerId('')
      setAcquisitionChannel(isAtHome ? 'retail' : 'in_shop')
      const prevMaker = makers.find((m) => m.id === previousNonHomemadeMakerId)
      if (prevMaker) {
        setSelectedMakerId(prevMaker.id)
        setMakerSearchQuery(prevMaker.name)
      } else {
        setSelectedMakerId('')
        setMakerSearchQuery('')
      }
      return
    }

    if (selectedMakerId) {
      setPreviousNonHomemadeMakerId(selectedMakerId)
    }

    setSelectingHomemade(true)
    try {
      const normalized = HOMEMADE_MAKER_NAME.toLowerCase()
      const existing = makers.find(
        (m) => m.name.trim().toLowerCase() === normalized
      )
      if (existing) {
        setSelectedMakerId(existing.id)
        setMakerSearchQuery(existing.name)
        setSourceMakerId('')
        setAcquisitionChannel('homemade')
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
        setSourceMakerId('')
        setAcquisitionChannel('homemade')
        return
      }

      const { data: created, error } = await supabase
        .from('makers')
        .insert({
          name: HOMEMADE_MAKER_NAME,
          type: 'both',
          parent_maker_id: null,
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
      setSourceMakerId('')
      setAcquisitionChannel('homemade')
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
      setParlorSearchError(
        'Enter a parlor/brand name, address, or city first.'
      )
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
        const nameHit =
          cleanName && m.name.toLowerCase().includes(cleanName.toLowerCase())
        const cityHit =
          cleanCity &&
          (m.city || '').toLowerCase().includes(cleanCity.toLowerCase())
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

      const query = [cleanName, cleanAddress, cleanCity, cleanCountry]
        .filter(Boolean)
        .join(', ')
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
          sourceLabel: item.isSuggestedParlor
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

  function handleApplyParlorMatch(match) {
    const suggested = String(match.suggestedName || '').trim()
    if (suggested) {
      setNewMakerName(suggested)
      setDidYouMeanDismissed(false)
    }
    if (match.streetAddress) setNewMakerAddress(match.streetAddress)
    if (match.city) setNewMakerCity(match.city)
    if (match.country) setNewMakerCountry(match.country)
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
      if (entry.selectedFlavorId || query.length < 2) return null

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

  async function resolveCityLevelCoords(city, country) {
    const cleanCity = (city || '').trim()
    const cleanCountry = (country || '').trim()
    if (!cleanCity && !cleanCountry) return null

    const matchingMaker = makers.find(
      (m) =>
        hasValidCoords(m.lat, m.lng) &&
        cleanCity &&
        (m.city || '').trim().toLowerCase() === cleanCity.toLowerCase() &&
        (!cleanCountry ||
          (m.country || '').trim().toLowerCase() === cleanCountry.toLowerCase())
    )
    if (matchingMaker) {
      return { lat: matchingMaker.lat, lng: matchingMaker.lng }
    }

    const query = [cleanCity, cleanCountry].filter(Boolean).join(', ')
    const results = await geocodeLocationQuery(query)
    if (Array.isArray(results) && results.length > 0) {
      const first = results.find((r) => hasValidCoords(r.lat, r.lng))
      if (first) return { lat: first.lat, lng: first.lng }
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

    const parlorLat = selectedParlor?.lat
    const parlorLng = selectedParlor?.lng ?? selectedParlor?.lon
    const candidate = {
      name: nameToMatch.trim(),
      address: isAtHome ? null : incomingAddress,
      city: isAtHome ? null : selectedParlor?.city || null,
      country: isAtHome ? null : selectedParlor?.country || null,
      lat: !isAtHome && hasValidCoords(parlorLat, parlorLng) ? parlorLat : null,
      lng: !isAtHome && hasValidCoords(parlorLat, parlorLng) ? parlorLng : null,
    }

    const matched =
      (selectedParlor?.id
        ? currentMakers.find((m) => m.id === selectedParlor.id)
        : null) ||
      currentMakers.find((m) => isSameMakerLocation(m, candidate)) ||
      currentMakers.find(
        (m) => normalizeBrandKey(m.name) === normalizeBrandKey(nameToMatch)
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
        if (updated) setMakers((prev) => mergeMakerList(prev, updated))
      }
      return matched.id
    }

    if (!userId || creatingMakerRef.current.has(normalized)) return null

    creatingMakerRef.current.add(normalized)
    try {
      const { data: existingRows } = await supabase
        .from('makers')
        .select('*')
        .ilike('name', nameToMatch.trim())
        .limit(10)

      const existingDb = (existingRows || []).find((m) =>
        isSameMakerLocation(m, candidate)
      )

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

      let resolvedCoords =
        candidate.lat !== null && candidate.lng !== null
          ? { lat: candidate.lat, lng: candidate.lng }
          : null

      if (
        !isAtHome &&
        !resolvedCoords &&
        (selectedParlor?.city || selectedParlor?.country)
      ) {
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

      const isBrandEntry =
        isAtHome ||
        resolvedType === 'packaged_brand' ||
        (!incomingAddress && !selectedParlor?.city && !resolvedCoords)
      const parentMakerId = isBrandEntry
        ? null
        : findParentBrandId(nameToMatch, currentMakers)

      const { data, error } = await supabase
        .from('makers')
        .insert({
          name: nameToMatch.trim(),
          type: resolvedType,
          parent_maker_id: parentMakerId,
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
      .select(`id, flavors ( maker_id )`)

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

    if (selectedParlor?.id) {
      const byId = list.find((m) => m.id === selectedParlor.id)
      if (byId) {
        setSelectedMakerId(byId.id)
        setMakerSearchQuery(byId.name)
        return list
      }
    }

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
    if (showNearbyPicker && nearbyParlors.length > 0) {
      setShowNearbyPicker(false)
      return
    }

    if (isAtHome) {
      const currentSelected = makers.find((m) => m.id === selectedMakerId)
      const isHomemade =
        currentSelected?.name?.trim().toLowerCase() ===
        HOMEMADE_MAKER_NAME.toLowerCase()

      setIsAtHome(false)
      setAcquisitionChannel('in_shop')
      setSourceMakerId('')
      setParlorMatches([])
      setParlorSearchError('')
      setShowCityDropdown(false)
      setNewMakerAddress('')
      setNewMakerCity('')
      setNewMakerCountry('')
      setNewMakerCoords(null)
      setSelectedMatchAddress('')

      if (isHomemade) {
        const restore = makers.find((m) => m.id === previousNonHomemadeMakerId)
        if (restore) {
          setSelectedMakerId(restore.id)
          setMakerSearchQuery(restore.name)
        } else {
          setSelectedMakerId('')
          setMakerSearchQuery('')
        }
      }

      if (vessel === getDefaultAtHomeVessel() && VESSELS[0]) {
        setVessel(VESSELS[0])
      }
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
            (pos) =>
              resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            () =>
              reject(
                new Error(
                  'Location permission denied. Enable location or add a parlor manually.'
                )
              ),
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
        setNearbyError(
          'No parlors found within 2 miles. Try "+ Add New" to enter it manually.'
        )
      }
    } catch (err) {
      setNearbyError(err.message || 'Could not load nearby parlors.')
      setNearbyParlors([])
    } finally {
      setLoadingNearby(false)
    }
  }

  async function handlePickNearbyParlor(spot) {
    setErrorMsg('')
    if (isAtHome) {
      setIsAtHome(false)
      setAcquisitionChannel('in_shop')
      setSourceMakerId('')
      if (vessel === getDefaultAtHomeVessel() && VESSELS[0]) {
        setVessel(VESSELS[0])
      }
    }

    const spotAddress =
      (
        spot.street ||
        spot.address ||
        extractStreetAddress(spot, spot.name)
      ).trim() || null
    const spotLat = spot.lat
    const spotLng = spot.lng ?? spot.lon
    const candidate = {
      name: spot.name.trim(),
      address: spotAddress,
      city: spot.city || null,
      country: spot.country || null,
      lat: hasValidCoords(spotLat, spotLng) ? spotLat : null,
      lng: hasValidCoords(spotLat, spotLng) ? spotLng : null,
    }

    const existing = makers.find((m) => isSameMakerLocation(m, candidate))
    if (existing) {
      if (!existing.address && spotAddress) {
        const { data: updated } = await supabase
          .from('makers')
          .update({ address: spotAddress })
          .eq('id', existing.id)
          .select()
          .single()
        if (updated) setMakers((prev) => mergeMakerList(prev, updated))
      }
      setSelectedMakerId(existing.id)
      setMakerSearchQuery(existing.name)
      setShowNearbyPicker(false)
      return
    }

    const lockKey = `${normalizeBrandKey(candidate.name)}|${normalizeBrandKey(spotAddress || '')}|${normalizeBrandKey(candidate.city || '')}`
    if (creatingMakerRef.current.has(lockKey)) return
    creatingMakerRef.current.add(lockKey)
    setSelectingSpotId(spot.id)
    try {
      const { data: existingRows } = await supabase
        .from('makers')
        .select('*')
        .ilike('name', spot.name.trim())
        .limit(10)

      const existingDb = (existingRows || []).find((m) =>
        isSameMakerLocation(m, candidate)
      )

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

      let resolvedCoords =
        candidate.lat !== null && candidate.lng !== null
          ? { lat: candidate.lat, lng: candidate.lng }
          : null

      if (!resolvedCoords && (spot.city || spot.country)) {
        resolvedCoords = await resolveCityLevelCoords(spot.city, spot.country)
      }

      const parentMakerId = findParentBrandId(candidate.name, makers)
      const { data, error } = await supabase
        .from('makers')
        .insert({
          name: candidate.name,
          type: 'parlor',
          parent_maker_id: parentMakerId,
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
      creatingMakerRef.current.delete(lockKey)
      setSelectingSpotId(null)
    }
  }

  function updateFlavorEntry(id, patch) {
    setFlavors((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    )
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
      if (next.length === 1) setRatingMode('combo')
      return next
    })
  }

  function toggleNote(note) {
    setSelectedNotes((prev) =>
      prev.includes(note) ? prev.filter((item) => item !== note) : [...prev, note]
    )
  }

  function handleAddCustomNote(clean) {
    if (!selectedNotes.includes(clean)) {
      setSelectedNotes((prev) => [...prev, clean])
    }
  }

  async function handleCreateMaker() {
    if (creatingMaker) return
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

    const coordsSeed =
      !isAtHome &&
      safeMakerType !== 'packaged_brand' &&
      hasValidCoords(newMakerCoords?.lat, newMakerCoords?.lng)
        ? newMakerCoords
        : null

    const candidate = {
      name: cleanName,
      address: cleanAddress || null,
      city: cleanCity || null,
      country: cleanCountry || null,
      lat: coordsSeed?.lat ?? null,
      lng: coordsSeed?.lng ?? null,
    }

    const localDuplicate = makers.find((m) => isSameMakerLocation(m, candidate))
    if (localDuplicate) {
      setErrorMsg(
        safeMakerType === 'packaged_brand'
          ? 'This brand is already an option — search again!'
          : 'This parlor at that location is already an option — search again!'
      )
      return
    }

    const lockKey = `create:${normalizeBrandKey(cleanName)}|${normalizeBrandKey(cleanAddress)}|${normalizeBrandKey(cleanCity)}`
    if (creatingMakerRef.current.has(lockKey)) return
    creatingMakerRef.current.add(lockKey)
    setCreatingMaker(true)

    try {
      const { data: dbDuplicate } = await supabase
        .from('makers')
        .select('*')
        .ilike('name', cleanName)
        .limit(10)

      if (Array.isArray(dbDuplicate) && dbDuplicate.length > 0) {
        const matchedDb = dbDuplicate.find((row) =>
          isSameMakerLocation(row, candidate)
        )
        if (matchedDb) {
          setMakers((prev) => mergeMakerList(prev, matchedDb))
          setErrorMsg(
            safeMakerType === 'packaged_brand'
              ? 'This brand is already an option — search again!'
              : 'This parlor at that location is already an option — search again!'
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
        if (foundMatches.length > 0) return
      }

      let resolvedCoords = coordsSeed
      if (
        !isAtHome &&
        safeMakerType !== 'packaged_brand' &&
        !resolvedCoords &&
        (cleanAddress || cleanCity || cleanCountry)
      ) {
        const geoQuery = [cleanAddress, cleanCity, cleanCountry]
          .filter(Boolean)
          .join(', ')
        resolvedCoords = await resolveCityLevelCoords(geoQuery, cleanCountry)
      }

      const isBrandEntry =
        isAtHome ||
        safeMakerType === 'packaged_brand' ||
        (!cleanAddress && !cleanCity && !resolvedCoords)
      const parentMakerId = isBrandEntry
        ? null
        : findParentBrandId(cleanName, makers)

      const { data, error } = await supabase
        .from('makers')
        .insert({
          name: cleanName,
          type: safeMakerType,
          parent_maker_id: parentMakerId,
          address: cleanAddress || null,
          city: cleanCity || null,
          country: cleanCountry || null,
          lat:
            isAtHome || safeMakerType === 'packaged_brand'
              ? null
              : (resolvedCoords?.lat ?? null),
          lng:
            isAtHome || safeMakerType === 'packaged_brand'
              ? null
              : (resolvedCoords?.lng ?? null),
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
    } finally {
      creatingMakerRef.current.delete(lockKey)
      setCreatingMaker(false)
    }
  }

  async function resolveFlavorId(entry, overrideName = null) {
    const cleanName = (overrideName ?? entry.name).trim()
    const styleToUse =
      entry.baseStyle || ICE_CREAM_STYLES[0] || 'Traditional Scoop'
    if (!overrideName && entry.selectedFlavorId) return entry.selectedFlavorId

    const { data: existingExact } = await supabase
      .from('flavors')
      .select('id')
      .eq('maker_id', selectedMakerId)
      .ilike('name', cleanName)
      .maybeSingle()

    if (existingExact) return existingExact.id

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
    if (isAtHome || !maker || maker.type === 'packaged_brand') return null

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
        'Spots without packaged pints are for visiting parlors. Switch off At Home, or choose a Brand, Parlor & Brand, or Homemade.'
      )
      return
    }

    if (flavors.some((f) => !f.name.trim())) {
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

      const isHomemade =
        currentMaker?.name?.trim().toLowerCase() ===
        HOMEMADE_MAKER_NAME.toLowerCase()
      const resolvedSourceMakerId =
        isAtHome &&
        !isHomemade &&
        acquisitionChannel === 'parlor_takehome' &&
        sourceMakerId &&
        sourceMakerId !== currentMaker.id
          ? sourceMakerId
          : null

      const resolvedChannel = deriveAcquisitionChannel({
        isAtHome,
        isHomemade,
        hasSourceParlor:
          acquisitionChannel === 'parlor_takehome' ||
          Boolean(resolvedSourceMakerId),
      })

      const shopCoords = isAtHome
        ? null
        : await getShopLocationCoords(currentMaker)

      const baseCheckInPayload = {
        user_id: userId,
        vessel,
        comment: comment.trim() || null,
        tasting_notes: selectedNotes,
        photo_url: photoUrl,
        is_at_home: isAtHome,
        acquisition_channel: resolvedChannel,
        source_maker_id: resolvedSourceMakerId,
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
            flavor_breakdown: { mode: 'individual', items: resolvedItems },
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
        await syncCheckInTags(
          createdCheckInId,
          selectedTaggedUsers.map((u) => u.id)
        )
      }

      onSaved()
      onClose()
    } catch (err) {
      setErrorMsg(err.message)
    } finally {
      setSaving(false)
    }
  }

  const activeMaker = makers.find((m) => m.id === selectedMakerId)
  const isHomemadeSelected =
    activeMaker?.name?.trim().toLowerCase() ===
    HOMEMADE_MAKER_NAME.toLowerCase()
  const activeMakerAddress = isAtHome ? '' : formatStoreAddress(activeMaker)
  const activeChannel = deriveAcquisitionChannel({
    isAtHome,
    isHomemade: isHomemadeSelected,
    hasSourceParlor:
      acquisitionChannel === 'parlor_takehome' || Boolean(sourceMakerId),
  })

  return (
    <ModalShell
      title="Log a Scoop"
      subtitle={
        activeMaker
          ? `${activeMaker.name} • ${formatAcquisitionChannelLabel(activeChannel)}${activeMakerAddress ? ` • ${activeMakerAddress}` : ''}`
          : ''
      }
      onClose={onClose}
      errorMsg={errorMsg}
      formRef={formRef}
      onSubmit={handleSubmit}
      footerLabel="Post Scoop! 🍦"
      submittingLabel="Saving Scoop..."
      submitting={saving}
    >
      <div>
        <MakerToolbar
          isAtHome={isAtHome}
          showNearbyPicker={showNearbyPicker}
          onFindNearMe={handleFindNearMe}
          onToggleAtHome={handleToggleAtHome}
          isHomemadeSelected={isHomemadeSelected}
          selectingHomemade={selectingHomemade}
          onToggleHomemade={handleToggleHomemade}
          showNewMaker={showNewMaker}
          onToggleNewMaker={() =>
            showNewMaker
              ? setShowNewMaker(false)
              : handleStartNewMakerWithName(makerSearchQuery)
          }
        />

        {showNearbyPicker && (
          <NearbyParlorsPicker
            parlors={nearbyParlors}
            makers={makers}
            loading={loadingNearby}
            error={nearbyError}
            selectingSpotId={selectingSpotId}
            onPickParlor={handlePickNearbyParlor}
            onClose={() => setShowNearbyPicker(false)}
          />
        )}

        {showNewMaker ? (
          <NewMakerForm
            isAtHome={isAtHome}
            name={newMakerName}
            type={newMakerType}
            address={newMakerAddress}
            city={newMakerCity}
            country={newMakerCountry}
            matches={parlorMatches}
            searchError={parlorSearchError}
            searching={searchingParlor}
            submitting={creatingMaker}
            submitLabel="Save Brand / Parlor"
            namePlaceholder={
              isAtHome
                ? "Brand name (e.g., Oatly, Ben & Jerry's)"
                : "Brand or parlor name (e.g., Humphry Slocombe, Jeni's)"
            }
            didYouMeanMakers={newMakerDidYouMean}
            didYouMeanDismissed={didYouMeanDismissed}
            onDismissDidYouMean={() => setDidYouMeanDismissed(true)}
            onSelectDidYouMean={handleSelectExistingMaker}
            onNameChange={(val) => {
              setNewMakerName(val)
              setNewMakerCoords(null)
              setSelectedMatchAddress('')
              setLocationCheckedForKey('')
              setDidYouMeanDismissed(false)
            }}
            onTypeChange={(nextType) => {
              setNewMakerType(nextType)
              if (nextType === 'packaged_brand') {
                setNewMakerCoords(null)
                setSelectedMatchAddress('')
                setParlorMatches([])
              }
            }}
            onAddressChange={(val) => {
              setNewMakerAddress(val)
              setSelectedMatchAddress('')
              setLocationCheckedForKey('')
            }}
            onCityChange={(val) => {
              setNewMakerCity(val)
              setNewMakerCoords(null)
              setSelectedMatchAddress('')
              setLocationCheckedForKey('')
              setShowCityDropdown(true)
            }}
            onCountryChange={(val) => {
              setNewMakerCountry(val)
              setNewMakerCoords(null)
              setSelectedMatchAddress('')
              setLocationCheckedForKey('')
            }}
            onSearchLocation={() => runLocationLookup()}
            onApplyMatch={handleApplyParlorMatch}
            onSubmit={handleCreateMaker}
            cityDropdownRef={cityDropdownRef}
            showCityDropdown={showCityDropdown}
            onCityFocus={() => setShowCityDropdown(true)}
            citySuggestions={citySuggestions}
            loadingCitySuggestions={loadingCitySuggestions}
            onPickCitySuggestion={(sug) => {
              setNewMakerCity(sug.city)
              if (sug.country) setNewMakerCountry(sug.country)
              setSelectedMatchAddress('')
              setLocationCheckedForKey('')
              if (hasValidCoords(sug.lat, sug.lng)) {
                setNewMakerCoords({ lat: sug.lat, lng: sug.lng })
              }
              setShowCityDropdown(false)
            }}
          />
        ) : (
          <MakerCombobox
            makers={makers}
            filteredMakers={filteredMakers}
            catalogSuggestions={catalogSuggestions}
            resolvingBrand={resolvingBrand}
            selectedMakerId={selectedMakerId}
            searchQuery={makerSearchQuery}
            isOpen={showMakerDropdown}
            isAtHome={isAtHome}
            showClearButton
            showRichMeta
            scoopCounts={makerScoopCounts}
            didYouMeanMakers={searchDidYouMeanMakers}
            didYouMeanDismissed={didYouMeanDismissed}
            onDismissDidYouMean={() => setDidYouMeanDismissed(true)}
            onOpenChange={setShowMakerDropdown}
            onQueryChange={(val) => {
              setMakerSearchQuery(val)
              setDidYouMeanDismissed(false)
              setShowMakerDropdown(true)
              if (!val.trim()) {
                setSelectedMakerId('')
              } else {
                const exact = filteredMakers.find(
                  (m) => m.name.trim().toLowerCase() === val.trim().toLowerCase()
                )
                if (exact) setSelectedMakerId(exact.id)
              }
            }}
            onClear={() => {
              setMakerSearchQuery('')
              setSelectedMakerId('')
              setDidYouMeanDismissed(false)
              setShowMakerDropdown(true)
            }}
            onSelectMaker={handleSelectExistingMaker}
            onSelectCatalogBrand={handleSelectCatalogBrand}
            onStartNewMaker={handleStartNewMakerWithName}
            homemadeHelperText={
              activeMaker && isHomemadeSelected
                ? 'Homemade is for DIY scoops only; search or add a brand for store-bought pints.'
                : ''
            }
          />
        )}

        <AcquisitionChannelControls
          isAtHome={isAtHome}
          isHomemadeSelected={isHomemadeSelected}
          acquisitionChannel={activeChannel}
          onChangeChannel={(nextChannel) => {
            setAcquisitionChannel(nextChannel)
            if (nextChannel !== 'parlor_takehome') setSourceMakerId('')
          }}
          makers={makers}
          selectedMakerId={selectedMakerId}
          sourceMakerId={sourceMakerId}
          onChangeSourceMakerId={setSourceMakerId}
        />
      </div>

      {isMultiFlavor && (
        <div className="p-3 rounded-2xl bg-pink-50/70 border border-pink-100 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setRatingMode('combo')}
              className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${
                ratingMode === 'combo'
                  ? 'bg-pink-500 text-white border-pink-500'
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
                  ? 'bg-pink-500 text-white border-pink-500'
                  : 'bg-white text-gray-700 border-gray-200 hover:bg-pink-50'
              }`}
            >
              Rate Individually
            </button>
          </div>
          {ratingMode === 'individual' && (
            <p className="text-[11px] text-gray-500">
              Average {individualAvgRating?.toFixed(2)}★ (saved as{' '}
              {snappedIndividualAvgRating?.toFixed(1)} / 5.0)
            </p>
          )}
        </div>
      )}

      <div className="space-y-2.5">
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
                {isMultiFlavor ? `Flavor #${idx + 1}` : 'Flavor'}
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

            <div
              className={
                isMultiFlavor && ratingMode === 'individual'
                  ? 'grid grid-cols-1 sm:grid-cols-3 gap-2'
                  : ''
              }
            >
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
                  isMultiFlavor && ratingMode === 'individual'
                    ? 'sm:col-span-2'
                    : ''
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
              <div className="flex flex-wrap gap-1.5 pt-0.5">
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
                    className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-xs font-medium text-amber-950 hover:bg-amber-100"
                  >
                    {sim.name} {sim.avg_rating ? `(${sim.avg_rating}★)` : ''}
                  </button>
                ))}
              </div>
            )}

            {isMultiFlavor && ratingMode === 'individual' && (
              <RatingSlider
                compact
                label={entry.name.trim() || `Flavor #${idx + 1} Rating`}
                value={entry.rating}
                onChange={(val) => updateFlavorEntry(entry.id, { rating: val })}
              />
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
        <RatingSlider
          label={isMultiFlavor ? 'Combo Rating' : 'Rating'}
          value={isMultiFlavor ? comboRating : flavors[0].rating}
          onChange={(val) => {
            if (isMultiFlavor) setComboRating(val)
            else updateFlavorEntry(flavors[0].id, { rating: val })
          }}
        />
      )}

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            Style
          </label>
          <select
            required
            value={flavors[0].baseStyle}
            onChange={(e) =>
              updateFlavorEntry(flavors[0].id, { baseStyle: e.target.value })
            }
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
            Vessel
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

      <TastingNotesPicker
        selectedNotes={selectedNotes}
        onToggleNote={toggleNote}
        onAddCustomNote={handleAddCustomNote}
      />

      <FriendTagPicker
        candidates={mutualCandidates}
        selectedUsers={selectedTaggedUsers}
        onChangeSelectedUsers={setSelectedTaggedUsers}
      />

      <div>
        <label className="block text-xs font-semibold text-gray-700 mb-1">
          Comment <span className="text-gray-400 font-normal">(optional)</span>
        </label>
        <textarea
          rows={2}
          placeholder="How did it taste?"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
        />
      </div>

      <PhotoUploadRow
        photoFile={photoFile}
        onSelectFile={setPhotoFile}
        rightMeta={
          <span className="text-[11px] text-gray-400 flex items-center gap-1 max-w-[45%]">
            {isAtHome ? (
              <>
                <Home className="w-3.5 h-3.5 shrink-0 text-amber-700" />
                <span className="truncate">
                  {formatAcquisitionChannelLabel(activeChannel)}
                </span>
              </>
            ) : (
              <>
                <MapPin className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {activeMakerAddress || 'Brand / DIY'}
                </span>
              </>
            )}
          </span>
        }
      />
    </ModalShell>
  )
}
