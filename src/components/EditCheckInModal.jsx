import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAll'
import { takeBadgesOffScoop } from '../lib/badgeAttribution'
import { removeUnusedPhoto, uploadScoopPhoto } from '../lib/imageUtils'
import {
  geocodeLocationQuery,
  reverseGeocodeAddress,
} from '../lib/parlorSearch'
import { normalizeIceCreamStyle } from '../lib/flavorBreakdown'
import { getFlavorNameCorrection, getTidyFlavorName } from '../lib/flavorName'
import { useNearbyParlors } from '../lib/useNearbyParlors'
import { useParlorFinder } from '../lib/useParlorFinder'
import { useBranchCheck } from '../lib/useBranchCheck'
import { searchMakers, useShopSearch } from '../lib/shopSearch'
import { ICE_CREAM_STYLES, VESSELS } from '../constants/iceCreamOptions'
import {
  getCheckInTags,
  loadMutualFollowers,
  syncCheckInTags,
} from '../lib/checkinTags'
import {
  filterCatalogAgainstMakers,
  findCatalogBrandMatches,
  normalizeBrandKey,
  getBrandOfShop,
  resolveCatalogBrandToMaker,
} from '../lib/brandMatching'
import {
  getSpotStreet,
  isSameMakerLocation,
  makerTypeNeedsAddress,
} from '../lib/makerMatching'
import { getWhenHad, getWhenHadColumns, getWhenHadError } from '../lib/scoopDate'
import { addTypedNote } from '../lib/tastingNotes'
import { getExtras, withExtras } from '../lib/extras'
import { useMilkshake } from '../lib/useMilkshake'
import { useWantToScoop } from '../lib/useWantToScoop'
import { getNewInEdit } from '../lib/wantToScoop'
import { MilkshakeSwitch, RatingModePicker } from './MilkshakeRating'
import ExtrasPicker from './ExtrasPicker'
import WhenHadPicker from './WhenHadPicker'
import {
  ADDRESS_REQUIRED_MESSAGE,
  AcquisitionChannelControls,
  BranchNotice,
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
  isCheckInAtHome,
  getAverageOfFlavors,
  sanitizeRating,
} from './ScoopModalShared'
import MentionTextBox from './MentionTextBox'

function createFlavorRow(overrides = {}) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    flavorId: null,
    name: '',
    baseStyle: ICE_CREAM_STYLES[0] || '',
    rating: 4.0,
    ...overrides,
    keepName: overrides.name ?? null,
  }
}

function buildInitialStateFromItem(item) {
  const initialStyle =
    normalizeIceCreamStyle(item?.flavors?.base_style) ||
    ICE_CREAM_STYLES[0] ||
    'Traditional Scoop'
  const fallbackRating = sanitizeRating(item?.rating, 4.0)
  const breakdown = item?.flavor_breakdown
  const breakdownItems = Array.isArray(breakdown?.items) ? breakdown.items : []

  if (breakdown?.mode === 'individual' && breakdownItems.length > 1) {
    return {
      flavorRows: breakdownItems.map((entry, idx) =>
        createFlavorRow({
          id: `${item?.id || 'edit'}-row-${idx}`,
          flavorId:
            entry.flavor_id || (idx === 0 ? item?.flavor_id || null : null),
          name: String(entry.name || '').trim(),
          baseStyle:
            normalizeIceCreamStyle(entry.base_style || entry.baseStyle) ||
            initialStyle,
          rating: sanitizeRating(entry.rating, fallbackRating),
        })
      ),
      ratingMode: 'individual',
      rating: fallbackRating,
    }
  }

  if (breakdown?.mode === 'combo') {
    const rawComboName = String(
      breakdownItems[0]?.name || item?.flavors?.name || ''
    ).trim()
    const splitParts = rawComboName.includes(' + ')
      ? rawComboName
          .split(' + ')
          .map((p) => p.trim())
          .filter(Boolean)
      : []

    if (splitParts.length > 1) {
      return {
        flavorRows: splitParts.map((partName, idx) =>
          createFlavorRow({
            id: `${item?.id || 'edit'}-combo-${idx}`,
            flavorId: idx === 0 ? item?.flavor_id || null : null,
            name: partName,
            baseStyle:
              normalizeIceCreamStyle(
                breakdownItems[0]?.base_style || breakdownItems[0]?.baseStyle
              ) || initialStyle,
            rating: fallbackRating,
          })
        ),
        ratingMode: 'combo',
        rating: fallbackRating,
      }
    }
  }

  const singleName = String(
    breakdownItems[0]?.name || item?.flavors?.name || ''
  ).trim()
  const singleStyle =
    normalizeIceCreamStyle(
      breakdownItems[0]?.base_style || breakdownItems[0]?.baseStyle
    ) || initialStyle

  return {
    flavorRows: [
      createFlavorRow({
        id: `${item?.id || 'edit'}-single-0`,
        flavorId: item?.flavor_id || item?.flavors?.id || null,
        name: singleName,
        baseStyle: singleStyle,
        rating: fallbackRating,
      }),
    ],
    ratingMode: 'combo',
    rating: fallbackRating,
  }
}

export default function EditCheckInModal({ item, userId, onClose, onSaved }) {
  const { removeScooped } = useWantToScoop()
  const initialMaker = item?.flavors?.makers || null
  const initialFlavor = item?.flavors || null
  const initialAtHome = isCheckInAtHome(item)
  const initialState = useMemo(() => buildInitialStateFromItem(item), [item])

  const [flavorRows, setFlavorRows] = useState(initialState.flavorRows)
  const [ratingMode, setRatingMode] = useState(initialState.ratingMode)
  const [rating, setRating] = useState(initialState.rating)
  const [isAtHome, setIsAtHome] = useState(initialAtHome)
  const [acquisitionChannel, setAcquisitionChannel] = useState(() => {
    if (item?.acquisition_channel) return item.acquisition_channel
    const isHomemade =
      initialMaker?.name?.trim().toLowerCase() ===
      HOMEMADE_MAKER_NAME.toLowerCase()
    return deriveAcquisitionChannel({
      isAtHome: initialAtHome,
      isHomemade,
      hasSourceParlor: Boolean(item?.source_maker_id),
    })
  })
  const [sourceMakerId, setSourceMakerId] = useState(
    () => item?.source_maker_id || ''
  )

  const [makers, setMakers] = useState(() =>
    initialMaker ? [initialMaker] : []
  )
  const [selectedMakerId, setSelectedMakerId] = useState(
    () => initialMaker?.id || ''
  )
  const [previousNonHomemadeMakerId, setPreviousNonHomemadeMakerId] = useState(
    () =>
      initialMaker?.name?.trim().toLowerCase() !==
      HOMEMADE_MAKER_NAME.toLowerCase()
        ? initialMaker?.id || ''
        : ''
  )
  const [makerSearchQuery, setMakerSearchQuery] = useState(
    () => initialMaker?.name || ''
  )
  const [showMakerDropdown, setShowMakerDropdown] = useState(false)
  // False while the box only shows the name of the shop already picked
  const [searchTyped, setSearchTyped] = useState(false)
  const [resolvingBrand, setResolvingBrand] = useState(false)
  // The shop that "Grocery store" swapped for its brand, to go back to
  const swappedShopRef = useRef(null)
  const [selectingHomemade, setSelectingHomemade] = useState(false)

  const [showNearbyPicker, setShowNearbyPicker] = useState(false)
  const {
    nearbyParlors,
    nearbyCoords,
    loadingNearby,
    nearbyError,
    loadNearby,
    cancelNearby,
  } = useNearbyParlors()
  const [selectingSpotId, setSelectingSpotId] = useState(null)

  const [showNewMaker, setShowNewMaker] = useState(false)
  const [newMakerName, setNewMakerName] = useState('')
  const [newMakerType, setNewMakerType] = useState(() =>
    initialAtHome ? 'packaged_brand' : 'parlor'
  )
  const [newMakerAddress, setNewMakerAddress] = useState('')
  const [newMakerCity, setNewMakerCity] = useState('')
  const [newMakerCountry, setNewMakerCountry] = useState('')
  const [newMakerCoords, setNewMakerCoords] = useState(null)
  const finder = useParlorFinder()
  const [creatingMaker, setCreatingMaker] = useState(false)

  const [mutualCandidates, setMutualCandidates] = useState([])
  const [selectedTaggedUsers, setSelectedTaggedUsers] = useState(() => {
    const pre = Array.isArray(item?.tagged_users) ? item.tagged_users : []
    return pre.filter((u) => u?.id)
  })

  const [vessel, setVessel] = useState(() => item.vessel || VESSELS[0] || '')
  const [extras, setExtras] = useState(() => getExtras(item))
  const [selectedNotes, setSelectedNotes] = useState(
    Array.isArray(item.tasting_notes) ? item.tasting_notes : []
  )
  const [typedNote, setTypedNote] = useState('')
  const [comment, setComment] = useState(item.comment || '')
  const [photoUrl, setPhotoUrl] = useState(item.photo_url || null)
  const [photoFile, setPhotoFile] = useState(null)
  // Null until they change it, so saving anything else leaves the date alone
  const [whenHad, setWhenHad] = useState(null)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const formRef = useRef(null)
  const isMultiFlavor = flavorRows.length > 1
  const milkshake = useMilkshake({
    flavors: flavorRows,
    setFlavors: setFlavorRows,
    vessel,
    setVessel,
    ratingMode,
    setRatingMode,
    onCombine: (rows) => setRating(getAverageOfFlavors(rows)),
  })

  // Suggest nearby parlors as soon as the "Add New" form is open
  const suggestNearby =
    showNewMaker && !isAtHome && newMakerType !== 'packaged_brand'
  useEffect(() => {
    if (suggestNearby) loadNearby()
  }, [suggestNearby, loadNearby])

  useEffect(() => {
    let active = true
    async function loadMutualsAndExistingTags() {
      if (!userId) return
      const [mutuals, existingTags] = await Promise.all([
        loadMutualFollowers(userId).catch(() => []),
        getCheckInTags(item).catch(() => []),
      ])

      if (!active) return
      if (mutuals.length > 0) setMutualCandidates(mutuals)

      if (Array.isArray(existingTags) && existingTags.length > 0) {
        const mapped = existingTags
          .map((r) => {
            const p = r?.profiles || r?.tagged_profile || r
            const id = r?.tagged_user_id || p?.id
            if (!id) return null
            return {
              id,
              username: p?.username || 'scooper',
              display_name: p?.display_name || '',
              avatar_url: p?.avatar_url || null,
            }
          })
          .filter(Boolean)
        if (active) setSelectedTaggedUsers(mapped)
      }
    }

    loadMutualsAndExistingTags()
    return () => {
      active = false
    }
  }, [userId, item])

  useEffect(() => {
    let active = true
    fetchAllRows(() =>
      supabase
        .from('makers')
        .select('*')
        .order('name', { ascending: true })
        .order('id')
    ).then(({ data, error }) => {
        if (!active || error || !Array.isArray(data)) return
        setMakers(data)
        if (!selectedMakerId && initialMaker?.id) {
          const matchedById = data.find((m) => m.id === initialMaker.id)
          if (matchedById) {
            setSelectedMakerId(matchedById.id)
            setMakerSearchQuery(matchedById.name)
            return
          }
        }
        if (!selectedMakerId && initialMaker?.name) {
          const matched = data.find(
            (m) =>
              normalizeBrandKey(m.name) === normalizeBrandKey(initialMaker.name)
          )
          if (matched) {
            setSelectedMakerId(matched.id)
            setMakerSearchQuery(matched.name)
          }
        }
      })
    return () => {
      active = false
    }
  }, [initialMaker?.id, initialMaker?.name, selectedMakerId])

  function mergeMakerList(prev, incoming) {
    if (!incoming?.id) return prev
    const filtered = prev.filter((m) => m.id !== incoming.id)
    return [...filtered, incoming].sort((a, b) => a.name.localeCompare(b.name))
  }

  const filteredMakers = useMemo(() => {
    const q = makerSearchQuery.trim().toLowerCase()
    const activeObj = makers.find((m) => m.id === selectedMakerId)
    const activeLabel = activeObj ? activeObj.name.trim().toLowerCase() : ''

    if (!q || (q === activeLabel && !searchTyped)) return makers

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
      handleStartNewMaker(entry.name)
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

  function handleStartNewMaker(prefillName = '') {
    setNewMakerName(prefillName.trim())
    setNewMakerType(isAtHome ? 'packaged_brand' : 'parlor')
    setNewMakerAddress('')
    setNewMakerCity('')
    setNewMakerCountry('')
    setNewMakerCoords(null)
    finder.resetFinder()
    setShowNewMaker(true)
    setShowNearbyPicker(false)
    setShowMakerDropdown(false)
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
    handleStartNewMaker(spot.name)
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

    setSelectingSpotId(spot.id)
    try {
      const { data: existingRows } = await supabase
        .from('makers')
        .select('*')
        .ilike('name', spot.name.trim())
        .limit(10)

      const dbMatch = (existingRows || []).find((m) =>
        isSameMakerLocation(m, candidate)
      )
      if (dbMatch) {
        setMakers((prev) => mergeMakerList(prev, dbMatch))
        setSelectedMakerId(dbMatch.id)
        setMakerSearchQuery(dbMatch.name)
        setShowNearbyPicker(false)
        setShowNewMaker(false)
        setShowMakerDropdown(false)
        return
      }

      if (!spotAddress || !candidate.city) {
        await startNewMakerFromSpot({ ...spot, street: spotAddress })
        return
      }

      const { data, error } = await supabase
        .from('makers')
        .insert({
          name: candidate.name,
          type: pickedType,
          address: candidate.address,
          city: candidate.city,
          country: candidate.country,
          lat: candidate.lat,
          lng: candidate.lng,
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
      setSelectingSpotId(null)
    }
  }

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
      const restore = makers.find((m) => m.id === previousNonHomemadeMakerId)
      if (restore) {
        setSelectedMakerId(restore.id)
        setMakerSearchQuery(restore.name)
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

  async function resolveCoordsForMaker(maker) {
    if (isAtHome || !maker || maker.type === 'packaged_brand') return null
    if (hasValidCoords(maker.lat, maker.lng)) {
      return { lat: maker.lat, lng: maker.lng }
    }
    const query = [maker.address, maker.city, maker.country]
      .filter(Boolean)
      .join(', ')
    if (!query) return null

    const matches = await geocodeLocationQuery(query)
    if (Array.isArray(matches)) {
      const first = matches.find((m) => hasValidCoords(m.lat, m.lng))
      if (first) {
        const coords = { lat: first.lat, lng: first.lng }
        if (maker.id) {
          await supabase.from('makers').update(coords).eq('id', maker.id)
        }
        return coords
      }
    }
    return null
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

    const alreadyExistsMessage =
      newMakerType === 'packaged_brand'
        ? 'This brand is already an option — search again!'
        : 'This shop at that location is already an option — search again!'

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
      setErrorMsg(alreadyExistsMessage)
      return
    }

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
          setErrorMsg(alreadyExistsMessage)
          return
        }
      }

      let coords = coordsSeed
      if (needsAddress && !coords) {
        const checked = confirmedAddress
          ? null
          : await finder.checkAddress({
              address: cleanAddress,
              city: cleanCity,
              country: cleanCountry,
            })
        if (checked && !checked.known) return
        coords =
          checked?.coords ||
          (await resolveCoordsForMaker({
            name: cleanName,
            city: cleanCity,
            country: cleanCountry,
          }))
      }

      const { data, error } = await supabase
        .from('makers')
        .insert({
          name: cleanName,
          type: newMakerType,
          address: cleanAddress || null,
          city: cleanCity || null,
          country: cleanCountry || null,
          lat: coords?.lat ?? null,
          lng: coords?.lng ?? null,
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
    } finally {
      setCreatingMaker(false)
    }
  }

  function updateFlavorRow(id, patch) {
    setFlavorRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    )
  }

  function handleFlavorNameBlur(row) {
    const correction = getFlavorNameCorrection(row)
    if (correction) updateFlavorRow(row.id, correction)
  }

  function handleAddFlavorRow() {
    setFlavorRows((prev) => [
      ...prev,
      createFlavorRow({
        baseStyle: prev[0]?.baseStyle || ICE_CREAM_STYLES[0] || '',
        rating: sanitizeRating(rating, item?.rating),
      }),
    ])
  }

  function handleRemoveFlavorRow(id) {
    setFlavorRows((prev) => {
      if (prev.length <= 1) return prev
      const next = prev.filter((row) => row.id !== id)
      if (next.length === 1) setRatingMode('combo')
      return next
    })
  }

  async function resolveFlavorForMaker(
    targetMakerId,
    cleanFlavorName,
    cleanBaseStyle,
    preferredFlavorId = null
  ) {
    const currentFlavorId =
      preferredFlavorId || item.flavor_id || initialFlavor?.id || null
    const originalMakerId = initialFlavor?.maker_id || initialMaker?.id || null
    const originalName = String(initialFlavor?.name || '').trim()
    const originalStyle =
      normalizeIceCreamStyle(initialFlavor?.base_style) ||
      ICE_CREAM_STYLES[0] ||
      ''

    if (!targetMakerId) return currentFlavorId

    const { data: existingFlavor } = await supabase
      .from('flavors')
      .select('id, base_style')
      .eq('maker_id', targetMakerId)
      .ilike('name', cleanFlavorName)
      .maybeSingle()

    if (existingFlavor?.id) {
      if (normalizeIceCreamStyle(existingFlavor.base_style) !== cleanBaseStyle) {
        await supabase
          .from('flavors')
          .update({ base_style: cleanBaseStyle })
          .eq('id', existingFlavor.id)
      }
      return existingFlavor.id
    }

    if (
      targetMakerId === originalMakerId &&
      currentFlavorId &&
      cleanFlavorName.toLowerCase() === originalName.toLowerCase()
    ) {
      if (cleanBaseStyle !== originalStyle) {
        await supabase
          .from('flavors')
          .update({ base_style: cleanBaseStyle })
          .eq('id', currentFlavorId)
      }
      return currentFlavorId
    }

    const { data: createdFlavor, error: flavorErr } = await supabase
      .from('flavors')
      .insert({
        maker_id: targetMakerId,
        name: cleanFlavorName,
        base_style: cleanBaseStyle,
        created_by: userId,
      })
      .select('id')
      .single()

    if (flavorErr) throw flavorErr
    return createdFlavor.id
  }

  function toggleNote(note) {
    setSelectedNotes((prev) =>
      prev.includes(note) ? prev.filter((n) => n !== note) : [...prev, note]
    )
  }

  async function handleSave(e) {
    e.preventDefault()
    setErrorMsg('')

    if (flavorRows.some((row) => !String(row.name || '').trim())) {
      setErrorMsg(
        isMultiFlavor
          ? 'Please enter a name for every flavor or remove blank flavor rows.'
          : 'Please enter a flavor name.'
      )
      return
    }

    if (flavorRows.some((row) => !String(row.baseStyle || '').trim())) {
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

    const activeMaker =
      makers.find((m) => m.id === selectedMakerId) || initialMaker || null
    if (!activeMaker?.id) {
      setErrorMsg('Please pick a shop or brand, or choose Homemade.')
      return
    }

    setSaving(true)

    try {
      let nextPhotoUrl = photoUrl

      if (photoFile) {
        nextPhotoUrl = await uploadScoopPhoto(userId, photoFile)
      }

      const isHomemade =
        activeMaker.name?.trim().toLowerCase() ===
        HOMEMADE_MAKER_NAME.toLowerCase()
      const resolvedSourceMakerId =
        isAtHome &&
        !isHomemade &&
        acquisitionChannel === 'parlor_takehome' &&
        sourceMakerId &&
        sourceMakerId !== activeMaker.id
          ? sourceMakerId
          : null

      const resolvedChannel = deriveAcquisitionChannel({
        isAtHome,
        isHomemade,
        hasSourceParlor:
          acquisitionChannel === 'parlor_takehome' ||
          Boolean(resolvedSourceMakerId),
      })

      let nextLat = null
      let nextLng = null
      if (!isAtHome && activeMaker.type !== 'packaged_brand') {
        const resolvedCoords = await resolveCoordsForMaker(activeMaker)
        if (resolvedCoords) {
          nextLat = resolvedCoords.lat
          nextLng = resolvedCoords.lng
        } else if (hasValidCoords(item.checkin_lat, item.checkin_lng)) {
          nextLat = item.checkin_lat
          nextLng = item.checkin_lng
        }
      }

      const baseUpdatePayload = {
        vessel,
        comment: comment.trim() || null,
        // Includes a note still in the box, typed but never added
        tasting_notes: addTypedNote(
          selectedNotes,
          typedNote,
          flavorRows.map((row) => row.name)
        ),
        photo_url: nextPhotoUrl,
        is_at_home: isAtHome,
        acquisition_channel: resolvedChannel,
        source_maker_id: resolvedSourceMakerId,
        location_label: isAtHome ? SCOOPD_AT_HOME_LABEL : null,
        checkin_lat: isAtHome ? null : nextLat,
        checkin_lng: isAtHome ? null : nextLng,
        ...(whenHad && getWhenHadColumns(whenHad, item)),
      }

      let updatePayload = null

      if (isMultiFlavor && ratingMode === 'individual') {
        const resolvedItems = []
        for (const row of flavorRows) {
          const cleanName = getTidyFlavorName(row)
          const cleanStyle =
            normalizeIceCreamStyle(row.baseStyle) || ICE_CREAM_STYLES[0]
          const resolvedId = await resolveFlavorForMaker(
            activeMaker.id,
            cleanName,
            cleanStyle,
            row.flavorId
          )
          const safeRowRating = sanitizeRating(row.rating, item?.rating)
          resolvedItems.push({
            flavor_id: resolvedId,
            name: cleanName,
            base_style: cleanStyle,
            rating: safeRowRating,
          })
        }

        const avgRating =
          resolvedItems.reduce(
            (sum, entry) => sum + Number(entry.rating || 0),
            0
          ) / resolvedItems.length
        const exactAvg = sanitizeRating(avgRating, item?.rating)

        updatePayload = {
          ...baseUpdatePayload,
          flavor_id: resolvedItems[0].flavor_id,
          rating: exactAvg,
          flavor_breakdown: withExtras({ mode: 'individual', items: resolvedItems }, extras),
        }
      } else if (isMultiFlavor && ratingMode === 'combo') {
        const comboName = flavorRows.map(getTidyFlavorName).join(' + ')
        const comboStyle =
          normalizeIceCreamStyle(flavorRows[0].baseStyle) || ICE_CREAM_STYLES[0]
        const resolvedId = await resolveFlavorForMaker(
          activeMaker.id,
          comboName,
          comboStyle,
          flavorRows[0].flavorId
        )
        const safeRating = sanitizeRating(rating, item?.rating)

        updatePayload = {
          ...baseUpdatePayload,
          flavor_id: resolvedId,
          rating: safeRating,
          flavor_breakdown: withExtras(
            {
              mode: 'combo',
              items: [
                {
                  flavor_id: resolvedId,
                  name: comboName,
                  base_style: comboStyle,
                  rating: safeRating,
                },
              ],
            },
            extras
          ),
        }
      } else {
        const singleName = getTidyFlavorName(flavorRows[0])
        const singleStyle =
          normalizeIceCreamStyle(flavorRows[0].baseStyle) || ICE_CREAM_STYLES[0]
        const resolvedId = await resolveFlavorForMaker(
          activeMaker.id,
          singleName,
          singleStyle,
          flavorRows[0].flavorId
        )
        const safeRating = sanitizeRating(rating, item?.rating)

        updatePayload = {
          ...baseUpdatePayload,
          flavor_id: resolvedId,
          rating: safeRating,
          flavor_breakdown: withExtras(
            {
              mode: 'single',
              items: [
                {
                  flavor_id: resolvedId,
                  name: singleName,
                  base_style: singleStyle,
                  rating: safeRating,
                },
              ],
            },
            extras
          ),
        }
      }

      const { error: updateError } = await supabase
        .from('check_ins')
        .update(updatePayload)
        .eq('id', item.id)
        .eq('user_id', userId)

      if (updateError) throw updateError
      if (whenHad) await takeBadgesOffScoop(userId, item.id)
      if (item.photo_url !== nextPhotoUrl) void removeUnusedPhoto(item.photo_url)

      await syncCheckInTags(
        item.id,
        selectedTaggedUsers.map((u) => u.id)
      )

      if (!isHomemade) {
        void removeScooped(
          getNewInEdit(item, {
            shop: activeMaker,
            flavorNames: flavorRows.map(getTidyFlavorName),
            visitedShop: !isAtHome,
          })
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

  const activeMaker = makers.find((m) => m.id === selectedMakerId) || initialMaker
  // Only for a newly picked shop: where someone is while fixing a typo in an old
  // scoop says nothing about where they had it
  const branchCheck = useBranchCheck({
    maker: isAtHome || activeMaker?.id === initialMaker?.id ? null : activeMaker,
    makers,
  })
  const isHomemadeSelected =
    activeMaker?.name?.trim().toLowerCase() ===
    HOMEMADE_MAKER_NAME.toLowerCase()
  const activeChannel = deriveAcquisitionChannel({
    isAtHome,
    isHomemade: isHomemadeSelected,
    hasSourceParlor:
      acquisitionChannel === 'parlor_takehome' || Boolean(sourceMakerId),
  })
  const headerFlavorLabel = isMultiFlavor
    ? ratingMode === 'individual'
      ? `${flavorRows.length} flavors`
      : flavorRows
          .map((r) => r.name.trim())
          .filter(Boolean)
          .join(' + ') || 'Multi-Flavor Scoop'
    : flavorRows[0]?.name.trim() || item.flavors?.name || 'Scoop'

  return (
    <>
    <ModalShell
      title="Edit Scoop"
      subtitle={`${headerFlavorLabel} • ${activeMaker?.name || item.flavors?.makers?.name || ''} • ${formatAcquisitionChannelLabel(activeChannel)}`}
      onClose={onClose}
      errorMsg={errorMsg}
      formRef={formRef}
      onSubmit={handleSave}
      footerLabel="Save Changes"
      submittingLabel="Saving Changes..."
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
          onCancelNewMaker={() => {
            setShowNewMaker(false)
            // Nothing was added, so show the shop the scoop still has
            setMakerSearchQuery(activeMaker?.name || '')
          }}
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
            onNameChange={(val) => {
              setNewMakerName(val)
              finder.clearChecks()
              setNewMakerCoords(null)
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
            onOpenChange={(open) => {
              if (open && !showMakerDropdown) setSearchTyped(false)
              // Nothing was picked, so show the shop the scoop still has
              if (!open) setMakerSearchQuery(activeMaker?.name || '')
              setShowMakerDropdown(open)
            }}
            onQueryChange={(val) => {
              setMakerSearchQuery(val)
              setShowMakerDropdown(Boolean(val.trim()))
              setSearchTyped(true)
            }}
            onSelectMaker={handleSelectExistingMaker}
            onSelectCatalogBrand={handleSelectCatalogBrand}
            onStartNewMaker={handleStartNewMaker}
            homemadeHelperText={
              activeMaker && isHomemadeSelected
                ? 'Homemade is for DIY scoops only.'
                : ''
            }
            footerAddress={formatStoreAddress(activeMaker)}
            pickedShop={activeMaker}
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
        </div>
      )}

      <div className="space-y-3">
        {flavorRows.map((row, idx) => (
          <div
            key={row.id}
            className={
              isMultiFlavor
                ? 'rounded-2xl bg-cream p-3.5 space-y-3'
                : 'space-y-2'
            }
          >
            <div className="flex items-center justify-between">
              <label className="field-label">
                {isMultiFlavor ? `Flavor ${idx + 1}` : 'Flavor Name'}
              </label>
              {isMultiFlavor && (
                <button
                  type="button"
                  onClick={() => handleRemoveFlavorRow(row.id)}
                  className="text-[13px] font-medium text-muted hover:text-red-600 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                placeholder={
                  isMultiFlavor
                    ? `Flavor ${idx + 1} name`
                    : 'e.g., Honey Lavender'
                }
                value={row.name}
                onChange={(e) =>
                  updateFlavorRow(row.id, { name: e.target.value })
                }
                onBlur={() => handleFlavorNameBlur(row)}
                className={`field sm:col-span-2 ${isMultiFlavor ? 'bg-white' : ''}`}
              />

              <select
                required
                value={row.baseStyle}
                onChange={(e) => milkshake.pickStyle(row.id, e.target.value)}
                aria-label="Style"
                className={`field ${isMultiFlavor ? 'bg-white' : ''}`}
              >
                {ICE_CREAM_STYLES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            {isMultiFlavor && ratingMode === 'individual' && (
              <RatingSlider
                compact
                label={row.name.trim() || `Flavor ${idx + 1} Rating`}
                value={row.rating}
                onChange={(val) => updateFlavorRow(row.id, { rating: val })}
              />
            )}
          </div>
        ))}

        <button
          type="button"
          onClick={handleAddFlavorRow}
          className="btn-soft w-full"
        >
          <Plus className="w-4 h-4" /> Add another flavor
        </button>
      </div>

      {(!isMultiFlavor || ratingMode === 'combo') && (
        <RatingSlider
          label={isMultiFlavor ? 'Combo Rating' : 'Rating'}
          value={rating}
          onChange={setRating}
        />
      )}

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

      <ExtrasPicker extras={extras} onChange={setExtras} />

      <TastingNotesPicker
        flavorNames={flavorRows.map((row) => row.name)}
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
            savedTags={item.check_in_mentions}
            label="Comment"
            placeholder="Update your tasting notes. Type @ to mention a friend"
            boxClassName="rounded-2xl"
            textClassName="min-h-17 py-2.5"
          />
        </div>
      </div>

      <PhotoUploadRow
        photoFile={photoFile}
        photoUrl={photoUrl}
        onSelectFile={setPhotoFile}
        onRemovePhoto={() => {
          setPhotoUrl(null)
          setPhotoFile(null)
        }}
      />

      <WhenHadPicker
        value={whenHad || getWhenHad(item)}
        onChange={setWhenHad}
        checkIn={item}
      />
    </ModalShell>
    <MilkshakeSwitch milkshake={milkshake} />
    </>
  )
}