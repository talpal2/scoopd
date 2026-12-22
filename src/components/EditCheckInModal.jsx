import { useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { compressScoopImage } from '../lib/imageUtils'
import {
  geocodeLocationQuery,
  reverseGeocodeAddress,
  suggestParlorLocations,
} from '../lib/parlorSearch'
import { normalizeIceCreamStyle } from '../lib/flavorBreakdown'
import { useNearbyParlors } from '../lib/useNearbyParlors'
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
  resolveCatalogBrandToMaker,
} from '../lib/brandMatching'
import {
  getSpotStreet,
  isSameMakerLocation,
  makerTypeNeedsAddress,
} from '../lib/makerMatching'
import {
  ADDRESS_REQUIRED_MESSAGE,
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

function createFlavorRow(overrides = {}) {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    flavorId: null,
    name: '',
    baseStyle: ICE_CREAM_STYLES[0] || '',
    rating: 4.0,
    ...overrides,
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
  const [resolvingBrand, setResolvingBrand] = useState(false)
  const [selectingHomemade, setSelectingHomemade] = useState(false)

  const [showNearbyPicker, setShowNearbyPicker] = useState(false)
  const {
    nearbyParlors,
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
  const [parlorMatches, setParlorMatches] = useState([])
  const [searchingParlor, setSearchingParlor] = useState(false)
  const [parlorSearchError, setParlorSearchError] = useState('')
  const [creatingMaker, setCreatingMaker] = useState(false)

  const [mutualCandidates, setMutualCandidates] = useState([])
  const [selectedTaggedUsers, setSelectedTaggedUsers] = useState(() => {
    const pre = Array.isArray(item?.tagged_users) ? item.tagged_users : []
    return pre.filter((u) => u?.id)
  })

  const [vessel, setVessel] = useState(() => item.vessel || VESSELS[0] || '')
  const [selectedNotes, setSelectedNotes] = useState(
    Array.isArray(item.tasting_notes) ? item.tasting_notes : []
  )
  const [comment, setComment] = useState(item.comment || '')
  const [photoUrl, setPhotoUrl] = useState(item.photo_url || null)
  const [photoFile, setPhotoFile] = useState(null)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const formRef = useRef(null)
  const isMultiFlavor = flavorRows.length > 1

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
    supabase
      .from('makers')
      .select('*')
      .order('name', { ascending: true })
      .then(({ data, error }) => {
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

  const filteredMakers = useMemo(() => {
    const q = makerSearchQuery.trim().toLowerCase()
    const activeObj = makers.find((m) => m.id === selectedMakerId)
    const activeLabel = activeObj ? activeObj.name.trim().toLowerCase() : ''

    const baseList = isAtHome
      ? makers.filter((m) => m.type !== 'parlor')
      : makers

    if (!q || q === activeLabel) return baseList

    return baseList.filter((m) =>
      [m.name, m.address, m.city, m.country, formatMakerTypeLabel(m.type)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    )
  }, [makers, makerSearchQuery, selectedMakerId, isAtHome])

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
          hasSourceParlor: Boolean(sourceMakerId),
        })
      )
      setParlorMatches([])
      setParlorSearchError('')
      setNewMakerAddress('')
      setNewMakerCity('')
      setNewMakerCountry('')
      setNewMakerCoords(null)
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
    setShowMakerDropdown(false)
    setShowNewMaker(false)
    setShowNearbyPicker(false)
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
    setParlorMatches([])
    setParlorSearchError('')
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
      setParlorMatches([])
      setParlorSearchError('')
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
    setParlorSearchError(
      found
        ? 'This spot’s address was missing, so we filled in the closest one. Check it before saving.'
        : 'This spot’s address was missing. Type it in below to add the parlor.'
    )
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
        return
      }

      if (!spotAddress || !candidate.city) {
        await startNewMakerFromSpot({ ...spot, street: spotAddress })
        return
      }

      const parentMakerId = findParentBrandId(candidate.name, makers)
      const { data, error } = await supabase
        .from('makers')
        .insert({
          name: candidate.name,
          type: 'parlor',
          parent_maker_id: parentMakerId,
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

  async function handleSearchMatchingParlor() {
    if (!makerTypeNeedsAddress(newMakerType)) return
    const cleanName = newMakerName.trim()
    const cleanCity = newMakerCity.trim()
    const cleanCountry = newMakerCountry.trim()

    if (!cleanName && !cleanCity) {
      setParlorSearchError('Enter a parlor/brand name or city first.')
      return
    }

    setParlorSearchError('')
    setSearchingParlor(true)
    try {
      const query = [cleanName, cleanCity, cleanCountry]
        .filter(Boolean)
        .join(', ')
      const suggestions = await suggestParlorLocations({ query })
      const list = Array.isArray(suggestions) ? suggestions : []

      const mapped = list.map((sug, idx) => {
        const parsed = parseCityAndCountry(sug.label, sug.country || '')
        const resolvedCity = sug.city || parsed.city
        const resolvedCountry = sug.country || parsed.country
        const streetAddress = String(sug.streetAddress || '').trim()
        const previewText =
          [streetAddress, resolvedCity, resolvedCountry]
            .filter(Boolean)
            .join(', ') ||
          sug.label ||
          'Location match'

        return {
          id: sug.id || `edit-match-${idx}`,
          suggestedName: String(sug.placeName || '').trim(),
          name: sug.placeName || sug.name || cleanName || 'Parlor',
          streetAddress,
          city: resolvedCity,
          country: resolvedCountry,
          previewText,
          lat: hasValidCoords(sug.lat, sug.lng) ? sug.lat : null,
          lng: hasValidCoords(sug.lat, sug.lng) ? sug.lng : null,
          sourceLabel: sug.isSuggestedParlor
            ? 'Suggested parlor'
            : 'Location match',
        }
      })

      setParlorMatches(mapped.slice(0, 6))
      if (mapped.length === 0) {
        setParlorSearchError(
          'No matching locations found. Type its street address and city below to add it.'
        )
      }
    } catch (err) {
      setParlorSearchError(err.message || 'Could not search matching locations.')
      setParlorMatches([])
    } finally {
      setSearchingParlor(false)
    }
  }

  function handleApplyParlorMatch(match) {
    if (match.suggestedName) setNewMakerName(match.suggestedName)
    if (match.streetAddress) setNewMakerAddress(match.streetAddress)
    if (match.city) setNewMakerCity(match.city)
    if (match.country) setNewMakerCountry(match.country)
    if (hasValidCoords(match.lat, match.lng)) {
      setNewMakerCoords({ lat: match.lat, lng: match.lng })
    }
    setParlorMatches([])
    setParlorSearchError('')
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

  async function handleCreateMaker() {
    if (creatingMaker) return
    setErrorMsg('')
    const cleanName = newMakerName.trim()
    if (!cleanName) {
      setErrorMsg('Please enter a brand or parlor name.')
      return
    }

    const safeMakerType =
      isAtHome && newMakerType === 'parlor' ? 'packaged_brand' : newMakerType

    const needsAddress = makerTypeNeedsAddress(safeMakerType)
    const cleanAddress = needsAddress ? newMakerAddress.trim() : ''
    const cleanCity = needsAddress ? newMakerCity.trim() : ''
    const cleanCountry = needsAddress ? newMakerCountry.trim() : ''

    if (needsAddress && (!cleanAddress || !cleanCity)) {
      setErrorMsg(ADDRESS_REQUIRED_MESSAGE)
      if (parlorMatches.length === 0) await handleSearchMatchingParlor()
      return
    }

    const alreadyExistsMessage =
      safeMakerType === 'packaged_brand'
        ? 'This brand is already an option — search again!'
        : 'This parlor at that location is already an option — search again!'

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
        coords = await resolveCoordsForMaker({
          name: cleanName,
          address: cleanAddress,
          city: cleanCity,
          country: cleanCountry,
        })
      }

      const parentMakerId = needsAddress
        ? findParentBrandId(cleanName, makers)
        : null

      const { data, error } = await supabase
        .from('makers')
        .insert({
          name: cleanName,
          type: safeMakerType,
          parent_maker_id: parentMakerId,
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

  function handleAddCustomNote(clean) {
    if (!selectedNotes.includes(clean)) {
      setSelectedNotes((prev) => [...prev, clean])
    }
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

    const activeMaker =
      makers.find((m) => m.id === selectedMakerId) || initialMaker || null
    if (!activeMaker?.id) {
      setErrorMsg('Please select or add a Brand, Parlor, or Homemade maker.')
      return
    }

    if (isAtHome && activeMaker.type === 'parlor') {
      setErrorMsg(
        'Spots without packaged pints are for visiting parlors. Switch off At Home, or choose a Brand, Parlor & Brand, or Homemade.'
      )
      return
    }

    setSaving(true)

    try {
      let nextPhotoUrl = photoUrl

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
        nextPhotoUrl = publicUrlData.publicUrl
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
        tasting_notes: selectedNotes,
        photo_url: nextPhotoUrl,
        is_at_home: isAtHome,
        acquisition_channel: resolvedChannel,
        source_maker_id: resolvedSourceMakerId,
        location_label: isAtHome ? SCOOPD_AT_HOME_LABEL : null,
        checkin_lat: isAtHome ? null : nextLat,
        checkin_lng: isAtHome ? null : nextLng,
      }

      let updatePayload = null

      if (isMultiFlavor && ratingMode === 'individual') {
        const resolvedItems = []
        for (const row of flavorRows) {
          const cleanName = row.name.trim()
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
          flavor_breakdown: { mode: 'individual', items: resolvedItems },
        }
      } else if (isMultiFlavor && ratingMode === 'combo') {
        const comboName = flavorRows.map((row) => row.name.trim()).join(' + ')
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
          flavor_breakdown: {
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
        }
      } else {
        const singleName = flavorRows[0].name.trim()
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
          flavor_breakdown: {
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
        }
      }

      const { error: updateError } = await supabase
        .from('check_ins')
        .update(updatePayload)
        .eq('id', item.id)
        .eq('user_id', userId)

      if (updateError) throw updateError

      await syncCheckInTags(
        item.id,
        selectedTaggedUsers.map((u) => u.id)
      )

      onSaved()
      onClose()
    } catch (err) {
      setErrorMsg(err.message)
    } finally {
      setSaving(false)
    }
  }

  const activeMaker = makers.find((m) => m.id === selectedMakerId) || initialMaker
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
  const headerFlavorLabel = isMultiFlavor
    ? ratingMode === 'individual'
      ? `${flavorRows.length} flavors`
      : flavorRows
          .map((r) => r.name.trim())
          .filter(Boolean)
          .join(' + ') || 'Multi-Flavor Scoop'
    : flavorRows[0]?.name.trim() || item.flavors?.name || 'Scoop'

  return (
    <ModalShell
      title="Edit Scoop"
      subtitle={`${headerFlavorLabel} • ${activeMaker?.name || item.flavors?.makers?.name || ''} • ${formatAcquisitionChannelLabel(activeChannel)}`}
      onClose={onClose}
      errorMsg={errorMsg}
      formRef={formRef}
      onSubmit={handleSave}
      footerLabel="Save Changes"
      submittingLabel="Saving Changes..."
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
              : handleStartNewMaker(
                  // Don't carry over the name of the parlor already picked
                  makerSearchQuery === activeMaker?.name ? '' : makerSearchQuery
                )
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

        {suggestNearby && !showNearbyPicker && (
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
            submitLabel="Save & Select Location"
            onNameChange={(val) => {
              setNewMakerName(val)
              setNewMakerCoords(null)
            }}
            onTypeChange={(nextType) => {
              setNewMakerType(nextType)
              if (nextType === 'packaged_brand') {
                setNewMakerCoords(null)
                setParlorMatches([])
              }
            }}
            onAddressChange={(val) => {
              setNewMakerAddress(val)
            }}
            onCityChange={(val) => {
              setNewMakerCity(val)
              setNewMakerCoords(null)
            }}
            onCountryChange={(val) => {
              setNewMakerCountry(val)
              setNewMakerCoords(null)
            }}
            onSearchLocation={handleSearchMatchingParlor}
            onApplyMatch={handleApplyParlorMatch}
            onSubmit={handleCreateMaker}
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
            onOpenChange={setShowMakerDropdown}
            onQueryChange={(val) => {
              setMakerSearchQuery(val)
              setShowMakerDropdown(true)
              const exact = filteredMakers.find(
                (m) => m.name.trim().toLowerCase() === val.trim().toLowerCase()
              )
              if (exact) setSelectedMakerId(exact.id)
            }}
            onSelectMaker={handleSelectExistingMaker}
            onSelectCatalogBrand={handleSelectCatalogBrand}
            homemadeHelperText={
              activeMaker && isHomemadeSelected
                ? 'Homemade is for DIY scoops only.'
                : ''
            }
            footerAddress={activeMakerAddress}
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
        <div className="grid grid-cols-2 gap-2 p-2.5 rounded-2xl bg-pink-50/70 border border-pink-100">
          <button
            type="button"
            onClick={() => setRatingMode('combo')}
            className={`py-2 px-3 rounded-xl text-xs font-bold border transition ${
              ratingMode === 'combo'
                ? 'bg-pink-500 text-white border-pink-500'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-pink-50'
            }`}
          >
            Combo Rating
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
      )}

      <div className="space-y-2.5">
        {flavorRows.map((row, idx) => (
          <div
            key={row.id}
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
                  onClick={() => handleRemoveFlavorRow(row.id)}
                  className="text-xs font-semibold text-gray-400 hover:text-red-600 flex items-center gap-1"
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
                    ? `Flavor #${idx + 1} name`
                    : 'e.g., Honey Lavender'
                }
                value={row.name}
                onChange={(e) =>
                  updateFlavorRow(row.id, { name: e.target.value })
                }
                className="sm:col-span-2 w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white"
              />

              <select
                required
                value={row.baseStyle}
                onChange={(e) =>
                  updateFlavorRow(row.id, { baseStyle: e.target.value })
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

            {isMultiFlavor && ratingMode === 'individual' && (
              <RatingSlider
                compact
                label={row.name.trim() || `Flavor #${idx + 1} Rating`}
                value={row.rating}
                onChange={(val) => updateFlavorRow(row.id, { rating: val })}
              />
            )}
          </div>
        ))}

        <button
          type="button"
          onClick={handleAddFlavorRow}
          className="w-full py-2 rounded-xl border border-dashed border-pink-300 bg-pink-50/40 hover:bg-pink-50 text-pink-700 text-xs font-bold flex items-center justify-center gap-1.5 transition"
        >
          <Plus className="w-3.5 h-3.5" /> Add Another Flavor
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
          placeholder="Update your tasting notes..."
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
        />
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
    </ModalShell>
  )
}