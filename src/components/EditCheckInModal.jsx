import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { compressScoopImage } from '../lib/imageUtils'
import { geocodeLocationQuery, suggestParlorLocations } from '../lib/parlorSearch'
import { normalizeIceCreamStyle } from '../lib/flavorBreakdown'
import { ICE_CREAM_STYLES, VESSELS, DEFAULT_TASTING_NOTES } from '../constants/iceCreamOptions'
import { getCheckInTags } from '../lib/checkinTags'
import {
  formatStoreAddress,
  HOMEMADE_MAKER_NAME,
  isCheckInAtHome,
  SCOOPD_AT_HOME_LABEL,
} from './LogScoopModal'
import {
  X,
  Camera,
  Trash2,
  Home,
  MapPin,
  Search,
  Plus,
  Check,
  ChevronDown,
  ChefHat,
  Loader2,
  UserPlus,
} from 'lucide-react'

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

function normalizeForMatch(value = '') {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function getDefaultAtHomeVessel() {
  if (VESSELS.includes('Pint')) return 'Pint'
  if (VESSELS.includes('Cup')) return 'Cup'
  return VESSELS[0] || ''
}

function getUserDisplayName(user) {
  const display = String(user?.display_name || '').trim()
  if (display) return display
  return user?.username ? `@${user.username}` : 'Scooper'
}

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

function hasValidCoords(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  )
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

function formatMakerTypeLabel(type) {
  if (type === 'parlor') return 'Parlor'
  if (type === 'packaged_brand') return 'Brand'
  return 'Parlor & Brand'
}

async function syncCheckInTags(checkinId, taggedUserIds) {
  const uniqueIds = Array.from(new Set((taggedUserIds || []).filter(Boolean)))
  const { data: existingRows, error: readErr } = await supabase
    .from('check_in_tags')
    .select('tagged_user_id')
    .eq('checkin_id', checkinId)

  if (readErr) throw readErr

  const existingIds = new Set((existingRows || []).map((r) => r.tagged_user_id))
  const nextIds = new Set(uniqueIds)

  const toDelete = [...existingIds].filter((id) => !nextIds.has(id))
  const toInsert = [...nextIds].filter((id) => !existingIds.has(id))

  if (toDelete.length > 0) {
    const { error: delErr } = await supabase
      .from('check_in_tags')
      .delete()
      .eq('checkin_id', checkinId)
      .in('tagged_user_id', toDelete)
    if (delErr) throw delErr
  }

  if (toInsert.length > 0) {
    const { error: insErr } = await supabase.from('check_in_tags').insert(
      toInsert.map((tagged_user_id) => ({
        checkin_id: checkinId,
        tagged_user_id,
      }))
    )
    if (insErr) throw insErr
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
    const rows = breakdownItems.map((entry, idx) =>
      createFlavorRow({
        id: `${item?.id || 'edit'}-row-${idx}`,
        flavorId: entry.flavor_id || (idx === 0 ? item?.flavor_id || null : null),
        name: String(entry.name || '').trim(),
        baseStyle:
          normalizeIceCreamStyle(entry.base_style || entry.baseStyle) || initialStyle,
        rating: sanitizeRating(entry.rating, fallbackRating),
      })
    )
    return {
      flavorRows: rows,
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

  const [makers, setMakers] = useState(() => (initialMaker ? [initialMaker] : []))
  const [selectedMakerId, setSelectedMakerId] = useState(() => initialMaker?.id || '')
  const [makerSearchQuery, setMakerSearchQuery] = useState(() => initialMaker?.name || '')
  const [showMakerDropdown, setShowMakerDropdown] = useState(false)
  const [selectingHomemade, setSelectingHomemade] = useState(false)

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
  const [parlorMatches, setParlorMatches] = useState([])
  const [searchingParlor, setSearchingParlor] = useState(false)
  const [parlorSearchError, setParlorSearchError] = useState('')
  const [creatingMaker, setCreatingMaker] = useState(false)

  // Tagged users (mutual follows)
  const [mutualCandidates, setMutualCandidates] = useState([])
  const [selectedTaggedUsers, setSelectedTaggedUsers] = useState(() => {
    const pre = Array.isArray(item?.tagged_users) ? item.tagged_users : []
    return pre.filter((u) => u?.id)
  })
  const [tagQuery, setTagQuery] = useState('')
  const [showTagDropdown, setShowTagDropdown] = useState(false)

  const [vessel, setVessel] = useState(() => item.vessel || VESSELS[0] || '')
  const [selectedNotes, setSelectedNotes] = useState(
    Array.isArray(item.tasting_notes) ? item.tasting_notes : []
  )
  const [customNote, setCustomNote] = useState('')
  const [comment, setComment] = useState(item.comment || '')
  const [photoUrl, setPhotoUrl] = useState(item.photo_url || null)
  const [photoFile, setPhotoFile] = useState(null)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  const makerComboboxRef = useRef(null)
  const tagComboboxRef = useRef(null)
  const isMultiFlavor = flavorRows.length > 1

  useEffect(() => {
    function handleClickOutside(e) {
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
    async function loadMutualsAndExistingTags() {
      if (!userId) return
      const [{ data: followsRows }, existingTags] = await Promise.all([
        supabase
          .from('follows')
          .select('follower_id, following_id')
          .or(`follower_id.eq.${userId},following_id.eq.${userId}`),
        (async () => {
          try {
            return await getCheckInTags(item)
          } catch {
            return []
          }
        })(),
      ])

      if (!active) return

      const following = new Set()
      const followers = new Set()
      for (const row of followsRows || []) {
        if (row.follower_id === userId) following.add(row.following_id)
        if (row.following_id === userId) followers.add(row.follower_id)
      }
      const mutualIds = [...following].filter((id) => followers.has(id) && id !== userId)

      if (mutualIds.length > 0) {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url')
          .in('id', mutualIds)
          .order('display_name', { ascending: true })
        if (active && Array.isArray(profiles)) {
          setMutualCandidates(profiles)
        }
      }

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
        if (!selectedMakerId && initialMaker?.name) {
          const matched = data.find(
            (m) => m.name.trim().toLowerCase() === initialMaker.name.trim().toLowerCase()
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
  }, [initialMaker?.name, selectedMakerId])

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

  function mergeMakerList(prev, incoming) {
    const normalizedIncoming = incoming.name.trim().toLowerCase()
    const filtered = prev.filter(
      (m) => m.id !== incoming.id && m.name.trim().toLowerCase() !== normalizedIncoming
    )
    return [...filtered, incoming].sort((a, b) => a.name.localeCompare(b.name))
  }

  const filteredMakers = useMemo(() => {
    const q = makerSearchQuery.trim().toLowerCase()
    const activeObj = makers.find((m) => m.id === selectedMakerId)
    const activeLabel = activeObj ? activeObj.name.trim().toLowerCase() : ''

    const baseList = isAtHome
      ? makers.filter((m) => m.type !== 'parlor')
      : makers

    if (!q || q === activeLabel) {
      return baseList
    }

    return baseList.filter((m) =>
      [m.name, m.address, m.city, m.country, formatMakerTypeLabel(m.type)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    )
  }, [makers, makerSearchQuery, selectedMakerId, isAtHome])

  function handleSelectExistingMaker(maker) {
    setSelectedMakerId(maker.id)
    setMakerSearchQuery(maker.name)
    setShowMakerDropdown(false)
    setShowNewMaker(false)
  }

  function handleStartNewMaker(prefillName = '') {
    setNewMakerName(prefillName.trim())
    setNewMakerType(isAtHome ? 'packaged_brand' : 'parlor')
    setNewMakerAddress('')
    setNewMakerCity('')
    setNewMakerCountry('')
    setNewMakerCoords(null)
    setSelectedMatchAddress('')
    setParlorMatches([])
    setParlorSearchError('')
    setShowNewMaker(true)
    setShowMakerDropdown(false)
  }

  async function handleSelectHomemade() {
    setErrorMsg('')
    setShowNewMaker(false)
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

  async function handleSearchMatchingParlor() {
    if (isAtHome) return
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
      const query = [cleanName, cleanCity, cleanCountry].filter(Boolean).join(', ')
      const suggestions = await suggestParlorLocations({ query })
      const list = Array.isArray(suggestions) ? suggestions : []

      const mapped = list.map((sug, idx) => {
        const parsed = parseCityAndCountry(sug.label, sug.country || '')
        const resolvedCity = sug.city || parsed.city
        const resolvedCountry = sug.country || parsed.country
        const streetAddress = String(sug.streetAddress || '').trim()
        const previewText =
          [streetAddress, resolvedCity, resolvedCountry].filter(Boolean).join(', ') ||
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
          sourceLabel: sug.isSuggestedParlor ? 'Suggested parlor' : 'Location match',
        }
      })

      setParlorMatches(mapped.slice(0, 6))
      if (mapped.length === 0) {
        setParlorSearchError('No matching locations found. You can still save with the fields above.')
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
    setSelectedMatchAddress(match.previewText || match.streetAddress || '')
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
    const query = [maker.address, maker.city, maker.country].filter(Boolean).join(', ')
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

    const cleanAddress =
      isAtHome || safeMakerType === 'packaged_brand'
        ? ''
        : newMakerAddress.trim() || selectedMatchAddress.trim()
    const cleanCity =
      isAtHome || safeMakerType === 'packaged_brand' ? '' : newMakerCity.trim()
    const cleanCountry =
      isAtHome || safeMakerType === 'packaged_brand' ? '' : newMakerCountry.trim()

    const alreadyExistsMessage =
      safeMakerType === 'packaged_brand'
        ? 'This brand is already an option — search again!'
        : 'This parlor is already an option — search again!'

    const normNewName = normalizeForMatch(cleanName)
    const normNewCity = normalizeForMatch(cleanCity)

    const localDuplicate = makers.find((m) => {
      if (normalizeForMatch(m.name) !== normNewName) return false
      if (!normNewCity) return true
      const mCity = normalizeForMatch(m.city)
      return !mCity || mCity === normNewCity
    })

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
        const matchedDb = dbDuplicate.find((row) => {
          if (normalizeForMatch(row.name) !== normNewName) return false
          if (!normNewCity) return true
          const rowCity = normalizeForMatch(row.city)
          return !rowCity || rowCity === normNewCity
        })
        if (matchedDb) {
          setMakers((prev) => mergeMakerList(prev, matchedDb))
          setErrorMsg(alreadyExistsMessage)
          return
        }
      }

      let coords =
        !isAtHome &&
        safeMakerType !== 'packaged_brand' &&
        hasValidCoords(newMakerCoords?.lat, newMakerCoords?.lng)
          ? newMakerCoords
          : null

      if (!isAtHome && safeMakerType !== 'packaged_brand' && !coords) {
        coords = await resolveCoordsForMaker({
          name: cleanName,
          address: cleanAddress,
          city: cleanCity,
          country: cleanCountry,
        })
      }

      const { data, error } = await supabase
        .from('makers')
        .insert({
          name: cleanName,
          type: safeMakerType,
          address: cleanAddress || null,
          city: cleanCity || null,
          country: cleanCountry || null,
          lat: isAtHome || safeMakerType === 'packaged_brand' ? null : (coords?.lat ?? null),
          lng: isAtHome || safeMakerType === 'packaged_brand' ? null : (coords?.lng ?? null),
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
    setFlavorRows((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)))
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
      if (next.length === 1) {
        setRatingMode('combo')
      }
      return next
    })
  }

  async function resolveFlavorForMaker(targetMakerId, cleanFlavorName, cleanBaseStyle, preferredFlavorId = null) {
    const currentFlavorId = preferredFlavorId || item.flavor_id || initialFlavor?.id || null
    const originalMakerId = initialFlavor?.maker_id || initialMaker?.id || null
    const originalName = String(initialFlavor?.name || '').trim()
    const originalStyle =
      normalizeIceCreamStyle(initialFlavor?.base_style) || ICE_CREAM_STYLES[0] || ''

    if (!targetMakerId) {
      return currentFlavorId
    }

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

  function handleAddCustomNote(e) {
    e.preventDefault()
    const clean = customNote.trim()
    if (!clean) return
    if (!selectedNotes.includes(clean)) {
      setSelectedNotes((prev) => [...prev, clean])
    }
    setCustomNote('')
  }

  async function handleSave(e) {
    e.preventDefault()
    setErrorMsg('')

    const hasEmptyFlavor = flavorRows.some((row) => !String(row.name || '').trim())
    if (hasEmptyFlavor) {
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

    const activeMaker = makers.find((m) => m.id === selectedMakerId) || initialMaker || null
    if (!activeMaker?.id) {
      setErrorMsg('Please select or add a Brand, Parlor, or Homemade maker.')
      return
    }

    if (isAtHome && activeMaker.type === 'parlor') {
      setErrorMsg(
        'Parlor-only spots are for visiting parlors. Turn off At Home or choose a Brand, Parlor & Brand, or Homemade.'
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
        location_label: isAtHome ? SCOOPD_AT_HOME_LABEL : null,
        checkin_lat: isAtHome ? null : nextLat,
        checkin_lng: isAtHome ? null : nextLng,
      }

      let updatePayload = null

      if (isMultiFlavor && ratingMode === 'individual') {
        const resolvedItems = []
        for (const row of flavorRows) {
          const cleanName = row.name.trim()
          const cleanStyle = normalizeIceCreamStyle(row.baseStyle) || ICE_CREAM_STYLES[0]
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
          resolvedItems.reduce((sum, entry) => sum + Number(entry.rating || 0), 0) /
          resolvedItems.length
        const exactAvg = sanitizeRating(avgRating, item?.rating)

        updatePayload = {
          ...baseUpdatePayload,
          flavor_id: resolvedItems[0].flavor_id,
          rating: exactAvg,
          flavor_breakdown: {
            mode: 'individual',
            items: resolvedItems,
          },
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
    activeMaker?.name?.trim().toLowerCase() === HOMEMADE_MAKER_NAME.toLowerCase()
  const activeMakerAddress = isAtHome ? '' : formatStoreAddress(activeMaker)
  const headerFlavorLabel = isMultiFlavor
    ? ratingMode === 'individual'
      ? `${flavorRows.length} flavors`
      : flavorRows.map((r) => r.name.trim()).filter(Boolean).join(' + ') || 'Multi-Flavor Scoop'
    : flavorRows[0]?.name.trim() || item.flavors?.name || 'Scoop'

  return (
    <div className="fixed inset-0 z-[1200] isolate bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="relative z-10 bg-white w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-extrabold text-gray-900">Edit Scoop</h2>
            <p className="text-xs text-pink-600 font-medium">
              {headerFlavorLabel} • {activeMaker?.name || item.flavors?.makers?.name}
            </p>
          </div>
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

        <form onSubmit={handleSave} className="mt-4 space-y-4">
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
                } else if (vessel === getDefaultAtHomeVessel() && VESSELS[0]) {
                  setVessel(VESSELS[0])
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

          {/* Maker selection */}
          <div>
            <div className="flex items-center justify-between gap-2 flex-wrap mb-1.5">
              <label className="text-xs font-semibold text-gray-700">
                {isAtHome
                  ? 'Brand or Maker (Store-bought brand or DIY Homemade)'
                  : 'Brand, Parlor, or Homemade'}
              </label>
              <div className="flex items-center gap-1.5">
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
                <button
                  type="button"
                  onClick={() =>
                    showNewMaker ? setShowNewMaker(false) : handleStartNewMaker(makerSearchQuery)
                  }
                  className="text-xs font-semibold text-pink-600 flex items-center gap-0.5"
                >
                  <Plus className="w-3.5 h-3.5" /> {showNewMaker ? 'Cancel' : 'Add New'}
                </button>
              </div>
            </div>

            {showNewMaker ? (
              <div className="p-3 rounded-2xl bg-pink-50/60 border border-pink-100 space-y-2.5">
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Brand or parlor name"
                    value={newMakerName}
                    onChange={(e) => {
                      setNewMakerName(e.target.value)
                      setNewMakerCoords(null)
                      setSelectedMatchAddress('')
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

                {!isAtHome && newMakerType !== 'packaged_brand' && parlorSearchError && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    {parlorSearchError}
                  </p>
                )}

                {!isAtHome && newMakerType !== 'packaged_brand' && parlorMatches.length > 0 && (
                  <div className="rounded-xl border border-pink-200 bg-white divide-y divide-pink-100 max-h-40 overflow-y-auto">
                    {parlorMatches.map((match) => (
                      <button
                        key={match.id}
                        type="button"
                        onClick={() => handleApplyParlorMatch(match)}
                        className="w-full text-left px-3 py-2 hover:bg-pink-50/60 transition flex items-start justify-between gap-2"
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
                    placeholder="Street address (Optional)"
                    value={newMakerAddress}
                    onChange={(e) => {
                      setNewMakerAddress(e.target.value)
                      setSelectedMatchAddress('')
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
                      <input
                        type="text"
                        placeholder="City"
                        value={newMakerCity}
                        onChange={(e) => {
                          setNewMakerCity(e.target.value)
                          setNewMakerCoords(null)
                          setSelectedMatchAddress('')
                        }}
                        className="px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Country"
                        value={newMakerCountry}
                        onChange={(e) => {
                          setNewMakerCountry(e.target.value)
                          setNewMakerCoords(null)
                          setSelectedMatchAddress('')
                        }}
                        className="px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                      />
                    </>
                  )}
                </div>

                <button
                  type="button"
                  disabled={creatingMaker}
                  onClick={handleCreateMaker}
                  className="w-full py-2 rounded-xl bg-pink-500 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {creatingMaker ? 'Checking & Saving...' : 'Save & Select Location'}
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
                          : 'Search parlors, brands, or cities...'
                      }
                      onFocus={() => setShowMakerDropdown(true)}
                      onChange={(e) => {
                        const val = e.target.value
                        setMakerSearchQuery(val)
                        setShowMakerDropdown(true)
                        const exact = filteredMakers.find(
                          (m) => m.name.trim().toLowerCase() === val.trim().toLowerCase()
                        )
                        if (exact) {
                          setSelectedMakerId(exact.id)
                        }
                      }}
                      className="w-full pl-9 pr-9 py-2 rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pink-400"
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowMakerDropdown((prev) => !prev)}
                      className="p-1 text-gray-400 hover:text-gray-600 absolute right-2 top-1/2 -translate-y-1/2"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                  </div>

                  {showMakerDropdown && (
                    <div className="absolute left-0 right-0 z-30 mt-1 max-h-48 overflow-y-auto rounded-2xl border border-pink-200 bg-white shadow-xl divide-y divide-pink-50 text-xs">
                      {filteredMakers.length > 0 ? (
                        filteredMakers.map((m) => {
                          const isSelected = m.id === selectedMakerId
                          const addrText = isAtHome ? '' : formatStoreAddress(m)
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => handleSelectExistingMaker(m)}
                              className={`w-full text-left px-3.5 py-2 hover:bg-pink-50/70 transition flex items-start justify-between gap-2 ${
                                isSelected ? 'bg-pink-50/60' : ''
                              }`}
                            >
                              <div className="min-w-0">
                                <p className="font-extrabold text-gray-900 truncate">{m.name}</p>
                                {addrText && (
                                  <p className="text-[11px] text-gray-500 truncate">{addrText}</p>
                                )}
                              </div>
                              {isSelected && (
                                <Check className="w-4 h-4 text-pink-600 shrink-0 mt-0.5" />
                              )}
                            </button>
                          )
                        })
                      ) : (
                        <div className="px-3.5 py-2.5 text-gray-500">
                          No matching saved {isAtHome ? 'brands' : 'places'}.
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {activeMaker && isHomemadeSelected && (
                  <p className="text-[11px] text-amber-800 bg-amber-50/70 border border-amber-200/80 rounded-xl px-2.5 py-1.5">
                    <strong>Homemade</strong> is for ice cream you made yourself. If this was bought at a store, add or select that brand instead.
                  </p>
                )}

                {!isAtHome && activeMakerAddress && (
                  <div className="px-2.5 py-1.5 rounded-xl bg-gray-50 border border-gray-100 flex items-center gap-1.5 text-[11px] text-gray-600">
                    <MapPin className="w-3.5 h-3.5 text-pink-500 shrink-0" />
                    <span className="truncate">{activeMakerAddress}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {isMultiFlavor && (
            <div className="p-3 rounded-2xl bg-pink-50/70 border border-pink-100 space-y-2">
              <p className="text-xs font-bold text-gray-800">Rating mode for these flavors</p>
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
                  Combo Rating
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
            </div>
          )}

          <div className="space-y-3">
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
                    {isMultiFlavor ? `Flavor #${idx + 1} (Required)` : 'Flavor Name (Required)'}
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
                      isMultiFlavor ? `Flavor #${idx + 1} name` : 'e.g., Honey Lavender'
                    }
                    value={row.name}
                    onChange={(e) => updateFlavorRow(row.id, { name: e.target.value })}
                    className="sm:col-span-2 w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white"
                  />

                  <select
                    required
                    value={row.baseStyle}
                    onChange={(e) => updateFlavorRow(row.id, { baseStyle: e.target.value })}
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
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[11px] font-semibold text-gray-600">
                        Rating for {row.name.trim() || `Flavor #${idx + 1}`}
                      </span>
                      <span className="text-xs font-extrabold text-pink-600">
                        {sanitizeRating(row.rating, item?.rating).toFixed(1)} / 5.0 🍦
                      </span>
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {RATING_VALUES.map((val) => {
                        const active = sanitizeRating(row.rating, item?.rating) === val
                        return (
                          <button
                            key={val}
                            type="button"
                            onClick={() => updateFlavorRow(row.id, { rating: val })}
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
              onClick={handleAddFlavorRow}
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
                  {sanitizeRating(rating, item?.rating).toFixed(1)} / 5.0 🍦
                </span>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {RATING_VALUES.map((val) => {
                  const active = sanitizeRating(rating, item?.rating) === val
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setRating(val)}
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
              <span>Tagged Friends (Mutual Follows)</span>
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
                        className="hover:text-pink-900"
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
                    filteredTagCandidates.map((candidate) => (
                      <button
                        key={candidate.id}
                        type="button"
                        onClick={() => {
                          setSelectedTaggedUsers((prev) => [...prev, candidate])
                          setTagQuery('')
                          setShowTagDropdown(false)
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-pink-50 font-semibold text-gray-800 flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{getUserDisplayName(candidate)}</span>
                        {candidate.username && (
                          <span className="text-[11px] text-gray-400 shrink-0">
                            @{candidate.username}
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

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">Vessel (Required)</label>
            <select
              required
              value={vessel}
              onChange={(e) => setVessel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
            >
              {VESSELS.map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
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
            <label className="block text-xs font-semibold text-gray-700 mb-1">Comment (Optional)</label>
            <textarea
              rows={2}
              placeholder="Update your tasting notes..."
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-gray-300 text-xs font-semibold text-gray-700 cursor-pointer hover:bg-gray-50">
                <Camera className="w-4 h-4 text-pink-500" />
                <span>{photoFile ? photoFile.name : photoUrl ? 'Replace Photo' : 'Add Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                />
              </label>

              {(photoUrl || photoFile) && (
                <button
                  type="button"
                  onClick={() => {
                    setPhotoUrl(null)
                    setPhotoFile(null)
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Remove Photo
                </button>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 text-white font-bold text-sm shadow-sm transition disabled:opacity-50"
          >
            {saving ? 'Saving Changes...' : 'Save Changes'}
          </button>
        </form>
      </div>
    </div>
  )
}