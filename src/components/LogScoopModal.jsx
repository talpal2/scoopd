import { useEffect, useMemo, useRef, useState } from 'react'
import { Home, MapPin, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAll'
import { uploadScoopPhoto } from '../lib/imageUtils'
import {
  geocodeLocationQuery,
  reverseGeocodeAddress,
} from '../lib/parlorSearch'
import { getFlavorNameCorrection, getTidyFlavorName } from '../lib/flavorName'
import { useNearbyParlors } from '../lib/useNearbyParlors'
import { useParlorFinder } from '../lib/useParlorFinder'
import { useBranchCheck } from '../lib/useBranchCheck'
import { searchMakers, useShopSearch } from '../lib/shopSearch'
import { ICE_CREAM_STYLES, VESSELS } from '../constants/iceCreamOptions'
import { loadMutualFollowers, syncCheckInTags } from '../lib/checkinTags'
import {
  extractStreetAddress,
  findDidYouMeanMakers,
  getSpotStreet,
  hasMakerLocation,
  isLikelySameShop,
  isSameMakerLocation,
  makerTypeNeedsAddress,
} from '../lib/makerMatching'
import {
  filterCatalogAgainstMakers,
  findCatalogBrandMatches,
  normalizeBrandKey,
  getBrandOfShop,
  resolveCatalogBrandToMaker,
} from '../lib/brandMatching'
import { getWhenHad, getWhenHadColumns, getWhenHadError } from '../lib/scoopDate'
import { addTypedNote } from '../lib/tastingNotes'
import { withExtras } from '../lib/extras'
import { getSuggestedStyle } from '../lib/milkshake'
import { useMilkshake } from '../lib/useMilkshake'
import { useWantToScoop } from '../lib/useWantToScoop'
import { MilkshakeSwitch, RatingModePicker } from './MilkshakeRating'
import ExtrasPicker from './ExtrasPicker'
import WhenHadPicker from './WhenHadPicker'
import {
  ADDRESS_REQUIRED_MESSAGE,
  AcquisitionChannelControls,
  BranchNotice,
  ClosestShops,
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
  isShop,
  formatAcquisitionChannelLabel,
  formatMakerTypeLabel,
  formatStoreAddress,
  getDefaultAtHomeVessel,
  hasValidCoords,
  parseCityAndCountry,
  getAverageOfFlavors,
  sanitizeRating,
} from './ScoopModalShared'
import MentionTextBox from './MentionTextBox'

function createFlavorEntry(overrides = {}) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: '',
    keepName: null,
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
  const { removeScooped } = useWantToScoop()
  const initialAtHome = Boolean(selectedParlor?.is_at_home)

  const [makers, setMakers] = useState([])
  const [makerScoopCounts, setMakerScoopCounts] = useState({})
  const [selectedMakerId, setSelectedMakerId] = useState('')
  const [previousNonHomemadeMakerId, setPreviousNonHomemadeMakerId] = useState('')
  const [makerSearchQuery, setMakerSearchQuery] = useState('')
  const [showMakerDropdown, setShowMakerDropdown] = useState(false)
  // False while the box only shows the name of the shop already picked
  const [searchTyped, setSearchTyped] = useState(false)
  const [resolvingBrand, setResolvingBrand] = useState(false)
  // The shop that "Grocery store" swapped for its brand, to go back to
  const swappedShopRef = useRef(null)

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
  const [didYouMeanDismissed, setDidYouMeanDismissed] = useState(false)

  const finder = useParlorFinder()

  const [citySuggestions, setCitySuggestions] = useState([])
  const [loadingCitySuggestions, setLoadingCitySuggestions] = useState(false)
  const [showCityDropdown, setShowCityDropdown] = useState(false)

  const [showNearbyPicker, setShowNearbyPicker] = useState(false)
  const {
    nearbyParlors,
    nearbyCoords,
    loadingNearby,
    nearbyError,
    loadNearby,
    loadNearbyQuietly,
    cancelNearby,
  } = useNearbyParlors()
  const [selectingSpotId, setSelectingSpotId] = useState(null)
  const [selectingHomemade, setSelectingHomemade] = useState(false)

  const [mutualCandidates, setMutualCandidates] = useState([])
  const [selectedTaggedUsers, setSelectedTaggedUsers] = useState([])

  const [flavors, setFlavors] = useState(() => [
    // Already known when logging from the Want to Scoop list
    createFlavorEntry({ name: selectedParlor?.flavor_name || '' }),
  ])
  const [ratingMode, setRatingMode] = useState('combo')
  const [comboRating, setComboRating] = useState(4.0)

  const [vessel, setVessel] = useState(() =>
    initialAtHome ? getDefaultAtHomeVessel() : VESSELS[0] || ''
  )
  const [extras, setExtras] = useState([])
  const [selectedNotes, setSelectedNotes] = useState([])
  const [typedNote, setTypedNote] = useState('')
  const [comment, setComment] = useState('')
  const [photoFile, setPhotoFile] = useState(null)
  // Null until they change it, so a card left open past midnight still means now
  const [whenHad, setWhenHad] = useState(null)

  const [creatingMaker, setCreatingMaker] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const creatingMakerRef = useRef(new Set())
  const initializedRef = useRef(false)
  const cityDropdownRef = useRef(null)
  const formRef = useRef(null)

  const isMultiFlavor = flavors.length > 1
  const milkshake = useMilkshake({
    flavors,
    setFlavors,
    vessel,
    setVessel,
    ratingMode,
    setRatingMode,
    onCombine: (entries) => setComboRating(getAverageOfFlavors(entries)),
  })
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

  // Suggest nearby parlors as soon as the "Add New" form is open
  const suggestNearby =
    showNewMaker && !isAtHome && newMakerType !== 'packaged_brand'
  useEffect(() => {
    if (suggestNearby) loadNearby()
  }, [suggestNearby, loadNearby])

  // Most people log while they're at the shop, so offer the closest ones first
  const canSuggestClosest =
    !isAtHome && !showNewMaker && !selectedMakerId && !targetMakerName
  useEffect(() => {
    if (canSuggestClosest) loadNearbyQuietly()
  }, [canSuggestClosest, loadNearbyQuietly])
  const showClosestShops =
    canSuggestClosest &&
    !showNearbyPicker &&
    !makerSearchQuery.trim() &&
    (loadingNearby || nearbyParlors.length > 0)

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

  const filteredMakers = useMemo(() => {
    const q = makerSearchQuery.trim().toLowerCase()
    const activeObj = makers.find((m) => m.id === selectedMakerId)
    const activeLabel = activeObj ? activeObj.name.trim().toLowerCase() : ''

    if (!q || (q === activeLabel && !searchTyped)) {
      return makers
    }

    return searchMakers(makers, q, formatMakerTypeLabel)
  }, [makers, makerSearchQuery, selectedMakerId, searchTyped])

  const shopSearch = useShopSearch({
    userId,
    query: makerSearchQuery,
    savedShops: filteredMakers,
    makers,
    isOpen: showMakerDropdown,
    brandsFirst: isAtHome,
    searchingMap:
      !isAtHome &&
      (searchTyped ||
        makerSearchQuery !== makers.find((m) => m.id === selectedMakerId)?.name),
  })

  const catalogSuggestions = useMemo(() => {
    const trimmedQuery = makerSearchQuery.trim()
    if (!isAtHome && !trimmedQuery) return []
    const dedupedCatalog = filterCatalogAgainstMakers(undefined, makers)
    return findCatalogBrandMatches(trimmedQuery, dedupedCatalog, 6)
  }, [isAtHome, makers, makerSearchQuery])

  const searchDidYouMeanMakers = useMemo(() => {
    const q = makerSearchQuery.trim()
    if (!q || selectedMakerId) return []
    if (searchMakers(makers, q, formatMakerTypeLabel).length > 0) return []
    return findDidYouMeanMakers(q, makers, 3)
  }, [makerSearchQuery, selectedMakerId, makers])

  const newMakerDidYouMean = useMemo(() => {
    const name = newMakerName.trim()
    if (!name) return []
    const exactOrContains = makers.some(
      (m) =>
        m.name.toLowerCase() === name.toLowerCase() ||
        m.name.toLowerCase().includes(name.toLowerCase())
    )
    if (exactOrContains) return []
    return findDidYouMeanMakers(name, makers, 3)
  }, [newMakerName, makers])

  function mergeMakerList(prev, incoming) {
    if (!incoming?.id) return prev
    const filtered = prev.filter((m) => m.id !== incoming.id)
    return [...filtered, incoming].sort((a, b) => a.name.localeCompare(b.name))
  }

  function handleToggleAtHome() {
    const next = !isAtHome
    setIsAtHome(next)
    if (next) {
      setShowNearbyPicker(false)
      cancelNearby()

      const currentSelected = makers.find((m) => m.id === selectedMakerId)
      const isHomemade =
        currentSelected?.name?.trim().toLowerCase() ===
        HOMEMADE_MAKER_NAME.toLowerCase()
      setAcquisitionChannel(
        deriveAcquisitionChannel({
          isAtHome: true,
          isHomemade,
          hasSourceParlor: Boolean(sourceMakerId) || isShop(currentSelected),
        })
      )
      finder.resetFinder()
      setShowCityDropdown(false)
      setNewMakerAddress('')
      setNewMakerCity('')
      setNewMakerCountry('')
      setNewMakerCoords(null)
      setNewMakerType('packaged_brand')
      if (!vessel || vessel === VESSELS[0]) {
        setVessel(getDefaultAtHomeVessel())
      }
    } else {
      setNewMakerType('parlor')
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

  /** From adding a shop to adding a store-bought brand, or back. */
  function handleSwitchNewMakerKind() {
    finder.resetFinder()
    setNewMakerCoords(null)
    if (!isAtHome) {
      // Store-bought pints are logged at home
      handleToggleAtHome()
      return
    }
    const nextType = makerTypeNeedsAddress(newMakerType) ? 'packaged_brand' : 'parlor'
    setNewMakerType(nextType)
    setAcquisitionChannel(nextType === 'parlor' ? 'parlor_takehome' : 'retail')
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
          isShop(maker) ||
          // Keep "From a shop" if they tapped it, not if the last shop set it
          (acquisitionChannel === 'parlor_takehome' &&
            !isShop(makers.find((m) => m.id === previousNonHomemadeMakerId))),
      })
    )
    setMakerSearchQuery(maker.name)
    setDidYouMeanDismissed(false)
    setShowMakerDropdown(false)
    setShowNewMaker(false)
    setShowNearbyPicker(false)
  }

  /** "Grocery store" or "From a shop". A grocery store's pint belongs to the brand. */
  async function handleChangeChannel(nextChannel) {
    const swapped = swappedShopRef.current
    if (nextChannel === 'parlor_takehome') {
      const shop = swapped?.brandId === selectedMakerId && makers.find((m) => m.id === swapped.shopId)
      if (shop) handleSelectExistingMaker(shop)
      setAcquisitionChannel(nextChannel)
      return
    }
    setSourceMakerId('')
    const shop = makers.find((m) => m.id === selectedMakerId)
    if (!isShop(shop)) {
      setAcquisitionChannel(nextChannel)
      return
    }
    setErrorMsg('')
    setResolvingBrand(true)
    try {
      const { maker } = await resolveCatalogBrandToMaker({
        entry: getBrandOfShop(shop),
        makers,
        supabase,
        userId,
      })
      setMakers((prev) => mergeMakerList(prev, maker))
      handleSelectExistingMaker(maker)
      setAcquisitionChannel(nextChannel)
      swappedShopRef.current = { brandId: maker.id, shopId: shop.id }
    } catch (err) {
      setErrorMsg(err.message || 'Could not switch to the store-bought brand.')
    } finally {
      setResolvingBrand(false)
    }
  }

  async function handleSelectCatalogBrand(entry) {
    setErrorMsg('')
    // Visiting a brand's shop: find that shop, so it's saved with its address
    if (!isAtHome && entry.type === 'both') {
      handleStartNewMakerWithName(entry.name)
      return
    }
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
    setDidYouMeanDismissed(false)
    finder.resetFinder()
    setShowNewMaker(true)
    setShowNearbyPicker(false)
    setShowMakerDropdown(false)
  }

  useEffect(() => {
    if (!showNewMaker || !makerTypeNeedsAddress(newMakerType)) return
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

        const remoteMatches = await geocodeLocationQuery(
          query,
          controller.signal,
          null,
          { asYouType: true }
        )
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
  }, [newMakerCity, showNewMaker, newMakerType, makers])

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

  // A suggested flavor belongs to the shop it was suggested for. Keeping it after
  // a switch would save the scoop at the old shop.
  useEffect(() => {
    setFlavors((prev) =>
      prev.map((item) => ({ ...item, selectedFlavorId: null, similarFlavors: [] }))
    )
  }, [selectedMakerId])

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
        getSpotStreet(selectedParlor) ||
        selectedParlor?.address ||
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
      currentMakers.find((m) =>
        // Going by name alone could pick a chain's shop in another city
        hasMakerLocation(candidate)
          ? isLikelySameShop(m, candidate)
          : normalizeBrandKey(m.name) === normalizeBrandKey(nameToMatch)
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

      if (!isAtHome && (!incomingAddress || !candidate.city)) {
        handleStartNewMakerWithName(candidate.name)
        finder.openCustom()
        setNewMakerAddress(incomingAddress || '')
        setNewMakerCity(candidate.city || '')
        setNewMakerCountry(candidate.country || '')
        return null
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

      const resolvedType = isAtHome ? 'packaged_brand' : 'parlor'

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
    const { data, error } = await fetchAllRows(() =>
      supabase.from('flavors').select('id, maker_id, check_ins(count)').order('id')
    )

    if (error || !Array.isArray(data)) return

    const counts = {}
    for (const row of data) {
      const scoopCount = row.check_ins?.[0]?.count || 0
      if (!row.maker_id || scoopCount === 0) continue
      counts[row.maker_id] = (counts[row.maker_id] || 0) + scoopCount
    }
    setMakerScoopCounts(counts)
  }

  async function loadMakers() {
    const [{ data }] = await Promise.all([
      fetchAllRows(() =>
        supabase
          .from('makers')
          .select('*')
          .order('name', { ascending: true })
          .order('id')
      ),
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

    return list
  }

  function handleFindNearMe() {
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
      finder.resetFinder()
      setShowCityDropdown(false)
      setNewMakerAddress('')
      setNewMakerCity('')
      setNewMakerCountry('')
      setNewMakerCoords(null)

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
    loadNearby()
  }

  async function startNewMakerFromSpot(spot) {
    handleStartNewMakerWithName(spot.name)
    finder.openCustom()
    setNewMakerAddress(spot.street || '')
    setNewMakerCity(spot.city || '')
    setNewMakerCountry(spot.country || '')
    const spotLng = spot.lng ?? spot.lon
    if (hasValidCoords(spot.lat, spotLng)) {
      setNewMakerCoords({ lat: Number(spot.lat), lng: Number(spotLng) })
    }

    const found = await reverseGeocodeAddress({
      lat: Number(spot.lat),
      lng: Number(spotLng),
    })
    // Never replace anything typed while the lookup was running
    if (found) {
      setNewMakerAddress((prev) => prev || found.street)
      setNewMakerCity((prev) => prev || found.city)
      setNewMakerCountry((prev) => prev || found.country)
    }
    finder.setMessage(
      found
        ? 'This spot’s address was missing, so we filled in the closest one. Check it before saving.'
        : 'This spot’s address was missing. Type it in below to add the shop.'
    )
  }

  function handlePickMatch(match) {
    if (match.maker) handleSelectExistingMaker(match.maker)
    else handlePickNearbyParlor(match)
  }

  function handleSwitchBranch({ branch, isSaved }) {
    if (isSaved) handleSelectExistingMaker(branch)
    else handlePickNearbyParlor(branch)
  }

  async function handleFindCurrentAddress() {
    setErrorMsg('')
    const found = await finder.findCurrentAddress()
    if (!found) return
    setNewMakerAddress(found.street)
    setNewMakerCity(found.city)
    setNewMakerCountry(found.country)
    setNewMakerCoords(found.coords)
  }

  async function handlePickNearbyParlor(spot) {
    setErrorMsg('')
    // Picked inside the "Add New" form: keep what was chosen there
    const pickedType = showNewMaker ? newMakerType : 'parlor'
    if (isAtHome && !showNewMaker) {
      setIsAtHome(false)
      setAcquisitionChannel('in_shop')
      setSourceMakerId('')
      if (vessel === getDefaultAtHomeVessel() && VESSELS[0]) {
        setVessel(VESSELS[0])
      }
    }

    const spotAddress = getSpotStreet(spot) || null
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
      setShowNewMaker(false)
      setShowMakerDropdown(false)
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
        setShowNewMaker(false)
        setShowMakerDropdown(false)
        return
      }

      if (!spotAddress || !candidate.city) {
        await startNewMakerFromSpot({ ...spot, street: spotAddress })
        return
      }

      let resolvedCoords =
        candidate.lat !== null && candidate.lng !== null
          ? { lat: candidate.lat, lng: candidate.lng }
          : null

      if (!resolvedCoords && (spot.city || spot.country)) {
        resolvedCoords = await resolveCityLevelCoords(spot.city, spot.country)
      }

      const { data, error } = await supabase
        .from('makers')
        .insert({
          name: candidate.name,
          type: pickedType,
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
      setShowNewMaker(false)
      setShowMakerDropdown(false)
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

  function handleFlavorNameBlur(entry) {
    // A suggested flavor keeps the name it is already saved under
    if (entry.selectedFlavorId) return
    const correction = getFlavorNameCorrection(entry)
    if (correction) updateFlavorEntry(entry.id, correction)
  }

  function getFlavorNameToSave(entry) {
    return entry.selectedFlavorId ? entry.name.trim() : getTidyFlavorName(entry)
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

  async function handleCreateMaker({
    confirmedNew = false,
    confirmedAddress = false,
  } = {}) {
    if (creatingMaker) return
    setErrorMsg('')
    const cleanName = newMakerName.trim()
    if (!cleanName) {
      setErrorMsg('Please enter a name.')
      return
    }

    const needsAddress = makerTypeNeedsAddress(newMakerType)
    const cleanAddress = needsAddress ? newMakerAddress.trim() : ''
    const cleanCity = needsAddress ? newMakerCity.trim() : ''
    const cleanCountry = needsAddress ? newMakerCountry.trim() : ''

    if (needsAddress && (!cleanAddress || !cleanCity)) {
      setErrorMsg(ADDRESS_REQUIRED_MESSAGE)
      return
    }

    const coordsSeed =
      needsAddress &&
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

    if (
      needsAddress &&
      !confirmedNew &&
      (await finder.checkDuplicates({ candidate, makers, spots: nearbyParlors }))
    ) {
      return
    }

    const localDuplicate = makers.find((m) => isSameMakerLocation(m, candidate))
    if (localDuplicate) {
      setErrorMsg(
        newMakerType === 'packaged_brand'
          ? 'This brand is already an option — search again!'
          : 'This shop at that location is already an option — search again!'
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
            newMakerType === 'packaged_brand'
              ? 'This brand is already an option — search again!'
              : 'This shop at that location is already an option — search again!'
          )
          return
        }
      }

      let resolvedCoords = coordsSeed
      if (needsAddress && !resolvedCoords) {
        const checked = confirmedAddress
          ? null
          : await finder.checkAddress({
              address: cleanAddress,
              city: cleanCity,
              country: cleanCountry,
            })
        if (checked && !checked.known) return
        resolvedCoords =
          checked?.coords ||
          (await resolveCityLevelCoords(cleanCity, cleanCountry))
      }

      const { data, error } = await supabase
        .from('makers')
        .insert({
          name: cleanName,
          type: newMakerType,
          address: cleanAddress || null,
          city: cleanCity || null,
          country: cleanCountry || null,
          lat: resolvedCoords?.lat ?? null,
          lng: resolvedCoords?.lng ?? null,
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
      setDidYouMeanDismissed(false)
      finder.resetFinder()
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
          ? 'Please pick a brand or shop, or choose Homemade.'
          : 'Please pick a shop.'
      )
      return
    }

    const currentMaker = makers.find((m) => m.id === selectedMakerId) || null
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

    const whenHadError = whenHad ? getWhenHadError(whenHad) : ''
    if (whenHadError) {
      setErrorMsg(whenHadError)
      return
    }

    setSaving(true)
    try {
      let photoUrl = null
      if (photoFile) {
        photoUrl = await uploadScoopPhoto(userId, photoFile)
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
        // Includes a note still in the box, typed but never added
        tasting_notes: addTypedNote(
          selectedNotes,
          typedNote,
          flavors.map((entry) => entry.name)
        ),
        photo_url: photoUrl,
        is_at_home: isAtHome,
        acquisition_channel: resolvedChannel,
        source_maker_id: resolvedSourceMakerId,
        location_label: isAtHome ? SCOOPD_AT_HOME_LABEL : null,
        checkin_lat: isAtHome ? null : (shopCoords?.lat ?? null),
        checkin_lng: isAtHome ? null : (shopCoords?.lng ?? null),
        ...(whenHad && getWhenHadColumns(whenHad)),
      }

      let createdCheckInId = null

      if (isMultiFlavor && ratingMode === 'individual') {
        const resolvedItems = []
        for (const entry of flavors) {
          const cleanName = getFlavorNameToSave(entry)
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
            flavor_breakdown: withExtras({ mode: 'individual', items: resolvedItems }, extras),
          })
          .select('id')
          .single()
        if (checkinError) throw checkinError
        createdCheckInId = created?.id
      } else if (isMultiFlavor && ratingMode === 'combo') {
        const comboName = flavors.map(getFlavorNameToSave).join(' + ')
        const flavorId = await resolveFlavorId(flavors[0], comboName)
        const safeComboRating = sanitizeRating(comboRating, 4.0)

        const { data: created, error: checkinError } = await supabase
          .from('check_ins')
          .insert({
            ...baseCheckInPayload,
            flavor_id: flavorId,
            rating: safeComboRating,
            flavor_breakdown: withExtras(
              {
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
              extras
            ),
          })
          .select('id')
          .single()
        if (checkinError) throw checkinError
        createdCheckInId = created?.id
      } else {
        const singleName = getFlavorNameToSave(flavors[0])
        const flavorId = await resolveFlavorId(flavors[0], singleName)
        const safeSingleRating = sanitizeRating(flavors[0].rating, 4.0)

        const { data: created, error: checkinError } = await supabase
          .from('check_ins')
          .insert({
            ...baseCheckInPayload,
            flavor_id: flavorId,
            rating: safeSingleRating,
            flavor_breakdown: withExtras(
              {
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
              extras
            ),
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

      if (!isHomemade) {
        void removeScooped({
          shop: currentMaker,
          flavorNames: flavors.map(getFlavorNameToSave),
          visitedShop: !isAtHome,
        })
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
  const branchCheck = useBranchCheck({
    maker: isAtHome ? null : activeMaker,
    makers,
  })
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
    <>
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
      footerLabel="Post Scoop!"
      submittingLabel="Saving Scoop..."
      submitting={saving || resolvingBrand}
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
          onCancelNewMaker={() => setShowNewMaker(false)}
          hideFindNearMe={showClosestShops}
        />

        {showClosestShops && (
          <ClosestShops
            spots={nearbyParlors}
            loading={loadingNearby}
            selectingSpotId={selectingSpotId}
            onPick={handlePickNearbyParlor}
            onShowMore={handleFindNearMe}
          />
        )}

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

        {suggestNearby && !showNearbyPicker && !finder.customOpen && (
          <NearbyParlorsPicker
            parlors={nearbyParlors}
            makers={makers}
            loading={loadingNearby}
            error={nearbyError}
            selectingSpotId={selectingSpotId}
            nameFilter={newMakerName}
            onPickParlor={handlePickNearbyParlor}
          />
        )}

        {showNewMaker ? (
          <NewMakerForm
            name={newMakerName}
            type={newMakerType}
            address={newMakerAddress}
            city={newMakerCity}
            country={newMakerCountry}
            finder={finder}
            selectingSpotId={selectingSpotId}
            submitting={creatingMaker}
            didYouMeanMakers={newMakerDidYouMean}
            didYouMeanDismissed={didYouMeanDismissed}
            onDismissDidYouMean={() => setDidYouMeanDismissed(true)}
            onSelectDidYouMean={handleSelectExistingMaker}
            onNameChange={(val) => {
              setNewMakerName(val)
              finder.clearChecks()
              setNewMakerCoords(null)
              setDidYouMeanDismissed(false)
            }}
            onSwitchKind={handleSwitchNewMakerKind}
            onAddressChange={(val) => {
              setNewMakerAddress(val)
              finder.clearChecks()
              setNewMakerCoords(null)
            }}
            onCityChange={(val) => {
              setNewMakerCity(val)
              finder.clearChecks()
              setNewMakerCoords(null)
              setShowCityDropdown(true)
            }}
            onCountryChange={(val) => {
              setNewMakerCountry(val)
              finder.clearChecks()
              setNewMakerCoords(null)
            }}
            onSearch={() =>
              finder.searchByName({
                name: newMakerName,
                makers,
                near: nearbyCoords || shopSearch.here,
              })
            }
            onPickMatch={handlePickMatch}
            onFindCurrentAddress={handleFindCurrentAddress}
            onSubmit={() => handleCreateMaker()}
            onConfirmNew={() => handleCreateMaker({ confirmedNew: true })}
            onConfirmAddress={() =>
              handleCreateMaker({ confirmedNew: true, confirmedAddress: true })
            }
            cityDropdownRef={cityDropdownRef}
            showCityDropdown={showCityDropdown}
            onCityFocus={() => setShowCityDropdown(true)}
            citySuggestions={citySuggestions}
            loadingCitySuggestions={loadingCitySuggestions}
            onPickCitySuggestion={(sug) => {
              setNewMakerCity(sug.city)
              if (sug.country) setNewMakerCountry(sug.country)
              // The pin comes from the full address on save, not the city center
              setNewMakerCoords(null)
              setShowCityDropdown(false)
            }}
          />
        ) : (
          <MakerCombobox
            shops={shopSearch.shops}
            loadingMap={shopSearch.loadingMap}
            selectingSpotId={selectingSpotId}
            onPickMapShop={handlePickNearbyParlor}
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
            onOpenChange={(open) => {
              if (open && !showMakerDropdown) setSearchTyped(false)
              setShowMakerDropdown(open)
            }}
            onQueryChange={(val) => {
              setMakerSearchQuery(val)
              setDidYouMeanDismissed(false)
              setShowMakerDropdown(Boolean(val.trim()))
              setSearchTyped(true)
              // Several shops can share a name, so only a tap picks one
              setSelectedMakerId('')
            }}
            onClear={() => {
              setMakerSearchQuery('')
              setSelectedMakerId('')
              setDidYouMeanDismissed(false)
              setShowMakerDropdown(false)
            }}
            onSelectMaker={handleSelectExistingMaker}
            onSelectCatalogBrand={handleSelectCatalogBrand}
            onStartNewMaker={handleStartNewMakerWithName}
            footerAddress={formatStoreAddress(activeMaker)}
            pickedShop={activeMaker}
            homemadeHelperText={
              activeMaker && isHomemadeSelected
                ? 'Homemade is for DIY scoops only; search or add a brand for store-bought pints.'
                : ''
            }
          />
        )}

        {!showNewMaker && (
          <BranchNotice
            maker={activeMaker}
            check={branchCheck}
            switching={selectingSpotId !== null}
            onSwitch={handleSwitchBranch}
          />
        )}

        <AcquisitionChannelControls
          isAtHome={isAtHome}
          isHomemadeSelected={isHomemadeSelected}
          acquisitionChannel={activeChannel}
          onChangeChannel={handleChangeChannel}
          disabled={resolvingBrand}
          makers={makers}
          selectedMakerId={selectedMakerId}
          sourceMakerId={sourceMakerId}
          onChangeSourceMakerId={setSourceMakerId}
        />
      </div>

      {isMultiFlavor && (
        <div className="space-y-2">
          <RatingModePicker
            ratingMode={ratingMode}
            onPick={milkshake.pickRatingMode}
            showComboOnly={milkshake.showComboOnly}
          />
          {ratingMode === 'individual' && (
            <p className="text-[13px] text-muted">
              Average {individualAvgRating?.toFixed(2)} (saved as{' '}
              {snappedIndividualAvgRating?.toFixed(1)} / 5.0)
            </p>
          )}
        </div>
      )}

      <div className="space-y-3">
        {flavors.map((entry, idx) => (
          <div
            key={entry.id}
            className={
              isMultiFlavor
                ? 'rounded-2xl bg-cream p-3.5 space-y-3'
                : 'space-y-2'
            }
          >
            <div className="flex items-center justify-between">
              <label className="field-label">
                {isMultiFlavor ? `Flavor ${idx + 1}` : 'Flavor'}
              </label>
              {isMultiFlavor && (
                <button
                  type="button"
                  onClick={() => handleRemoveFlavor(entry.id)}
                  className="text-[13px] font-medium text-muted hover:text-red-600 flex items-center gap-1"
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
                    ? `Flavor ${idx + 1} (e.g., Honey Lavender)`
                    : 'e.g., Honey Lavender, Mint Chip'
                }
                value={entry.name}
                onChange={(e) =>
                  updateFlavorEntry(entry.id, {
                    name: e.target.value,
                    selectedFlavorId: null,
                  })
                }
                onBlur={() => handleFlavorNameBlur(entry)}
                className={`field ${isMultiFlavor ? 'bg-white' : ''} ${
                  isMultiFlavor && ratingMode === 'individual'
                    ? 'sm:col-span-2'
                    : ''
                }`}
              />

              {isMultiFlavor && ratingMode === 'individual' && (
                <select
                  required
                  value={entry.baseStyle}
                  onChange={(e) => milkshake.pickStyle(entry.id, e.target.value)}
                  className="field bg-white"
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
                        baseStyle: getSuggestedStyle(sim.base_style, entry.baseStyle),
                        selectedFlavorId: sim.id,
                        similarFlavors: [],
                      })
                    }
                    className={`chip ${isMultiFlavor ? 'bg-white' : ''}`}
                  >
                    {sim.name} {sim.avg_rating ? `· ${sim.avg_rating}` : ''}
                  </button>
                ))}
              </div>
            )}

            {isMultiFlavor && ratingMode === 'individual' && (
              <RatingSlider
                compact
                label={entry.name.trim() || `Flavor ${idx + 1} Rating`}
                value={entry.rating}
                onChange={(val) => updateFlavorEntry(entry.id, { rating: val })}
              />
            )}
          </div>
        ))}

        <button
          type="button"
          onClick={handleAddFlavor}
          className="btn-soft w-full"
        >
          <Plus className="w-4 h-4" /> Add another flavor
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

      <div className="grid grid-cols-[1.15fr_1fr] gap-2.5">
        <div>
          <label className="field-label mb-1.5">
            Style
          </label>
          <select
            required
            value={flavors[0].baseStyle}
            onChange={(e) => milkshake.pickStyle(flavors[0].id, e.target.value)}
            className="field"
          >
            {ICE_CREAM_STYLES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="field-label mb-1.5">
            Vessel
          </label>
          <select
            required
            value={vessel}
            onChange={(e) => milkshake.pickVessel(e.target.value)}
            className="field"
          >
            {VESSELS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>

      <ExtrasPicker extras={extras} onChange={setExtras} />

      <TastingNotesPicker
        flavorNames={flavors.map((entry) => entry.name)}
        selectedNotes={selectedNotes}
        onToggleNote={toggleNote}
        onChangeSelectedNotes={setSelectedNotes}
        typedNote={typedNote}
        onTypedNoteChange={setTypedNote}
      />

      <FriendTagPicker
        candidates={mutualCandidates}
        selectedUsers={selectedTaggedUsers}
        onChangeSelectedUsers={setSelectedTaggedUsers}
      />

      <div>
        <label className="field-label mb-1.5">
          Comment <span className="text-muted font-normal">(optional)</span>
        </label>
        <div className="relative">
          <MentionTextBox
            value={comment}
            onChange={setComment}
            people={mutualCandidates}
            label="Comment"
            placeholder="How did it taste? Type @ to mention a friend"
            boxClassName="rounded-2xl"
            textClassName="min-h-17 py-2.5"
          />
        </div>
      </div>

      <PhotoUploadRow
        photoFile={photoFile}
        onSelectFile={setPhotoFile}
        onRemovePhoto={() => setPhotoFile(null)}
        rightMeta={
          <span className="text-[13px] text-muted flex min-w-0 max-w-full items-center gap-1">
            {isAtHome ? (
              <>
                <Home className="w-3.5 h-3.5 shrink-0" />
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

      <WhenHadPicker value={whenHad || getWhenHad()} onChange={setWhenHad} />
    </ModalShell>
    <MilkshakeSwitch milkshake={milkshake} />
    </>
  )
}
