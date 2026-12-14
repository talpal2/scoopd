import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { compressScoopImage } from '../lib/imageUtils'
import { geocodeLocationQuery, suggestParlorLocations } from '../lib/parlorSearch'
import { ICE_CREAM_STYLES, VESSELS, DEFAULT_TASTING_NOTES } from '../constants/iceCreamOptions'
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
} from 'lucide-react'

const RATING_VALUES = Array.from({ length: 11 }, (_, idx) => idx * 0.5)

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

function getInitialFlavorName(item) {
  const breakdownItems = item?.flavor_breakdown?.items
  if (Array.isArray(breakdownItems) && breakdownItems.length > 0) {
    const firstName = String(breakdownItems[0]?.name || '').trim()
    if (firstName) return firstName
  }
  return String(item?.flavors?.name || '').trim()
}

export default function EditCheckInModal({ item, userId, onClose, onSaved }) {
  const initialMaker = item?.flavors?.makers || null
  const initialFlavor = item?.flavors || null

  const [flavorName, setFlavorName] = useState(() => getInitialFlavorName(item))
  const [baseStyle, setBaseStyle] = useState(
    () => initialFlavor?.base_style || ICE_CREAM_STYLES[0] || ''
  )
  const [rating, setRating] = useState(Number(item.rating))
  const [isAtHome, setIsAtHome] = useState(() => isCheckInAtHome(item))

  const [makers, setMakers] = useState(() => (initialMaker ? [initialMaker] : []))
  const [selectedMakerId, setSelectedMakerId] = useState(() => initialMaker?.id || '')
  const [makerSearchQuery, setMakerSearchQuery] = useState(() => initialMaker?.name || '')
  const [showMakerDropdown, setShowMakerDropdown] = useState(false)
  const [selectingHomemade, setSelectingHomemade] = useState(false)

  const [showNewMaker, setShowNewMaker] = useState(false)
  const [newMakerName, setNewMakerName] = useState('')
  const [newMakerType, setNewMakerType] = useState('parlor')
  const [newMakerAddress, setNewMakerAddress] = useState('')
  const [newMakerCity, setNewMakerCity] = useState('')
  const [newMakerCountry, setNewMakerCountry] = useState('')
  const [newMakerCoords, setNewMakerCoords] = useState(null)
  const [selectedMatchAddress, setSelectedMatchAddress] = useState('')
  const [parlorMatches, setParlorMatches] = useState([])
  const [searchingParlor, setSearchingParlor] = useState(false)
  const [parlorSearchError, setParlorSearchError] = useState('')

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

  useEffect(() => {
    function handleClickOutside(e) {
      if (makerComboboxRef.current && !makerComboboxRef.current.contains(e.target)) {
        setShowMakerDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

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

    if (!q || q === activeLabel) {
      return makers
    }

    return makers.filter((m) =>
      [m.name, m.address, m.city, m.country, formatMakerTypeLabel(m.type)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    )
  }, [makers, makerSearchQuery, selectedMakerId])

  function handleSelectExistingMaker(maker) {
    setSelectedMakerId(maker.id)
    setMakerSearchQuery(maker.name)
    setShowMakerDropdown(false)
    setShowNewMaker(false)
  }

  function handleStartNewMaker(prefillName = '') {
    setNewMakerName(prefillName.trim())
    setNewMakerType('parlor')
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
    if (isAtHome || !maker) return null
    if (hasValidCoords(maker.lat, maker.lng)) {
      return { lat: maker.lat, lng: maker.lng }
    }
    const query = [maker.address, maker.city, maker.country].filter(Boolean).join(', ') || maker.name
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
    setErrorMsg('')
    const cleanName = newMakerName.trim()
    if (!cleanName) {
      setErrorMsg('Please enter a brand or parlor name.')
      return
    }

    const cleanAddress = isAtHome
      ? ''
      : newMakerAddress.trim() || selectedMatchAddress.trim()
    const cleanCity = isAtHome ? '' : newMakerCity.trim()
    const cleanCountry = isAtHome ? '' : newMakerCountry.trim()

    let coords =
      !isAtHome && hasValidCoords(newMakerCoords?.lat, newMakerCoords?.lng)
        ? newMakerCoords
        : null

    if (!isAtHome && !coords) {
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
        type: newMakerType,
        address: cleanAddress || null,
        city: cleanCity || null,
        country: cleanCountry || null,
        lat: isAtHome ? null : (coords?.lat ?? null),
        lng: isAtHome ? null : (coords?.lng ?? null),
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
  }

  async function resolveFlavorForMaker(targetMakerId, cleanFlavorName, cleanBaseStyle) {
    const currentFlavorId = item.flavor_id || initialFlavor?.id || null
    const originalMakerId = initialFlavor?.maker_id || initialMaker?.id || null
    const originalName = getInitialFlavorName(item)
    const originalStyle = initialFlavor?.base_style || ICE_CREAM_STYLES[0] || ''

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
      if (existingFlavor.base_style !== cleanBaseStyle) {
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

  function buildUpdatedBreakdown(resolvedFlavorId, cleanFlavorName, cleanBaseStyle) {
    const existingBreakdown = item?.flavor_breakdown
    const existingItems = Array.isArray(existingBreakdown?.items)
      ? existingBreakdown.items
      : []

    if (existingBreakdown?.mode === 'individual' && existingItems.length > 1) {
      const updatedItems = existingItems.map((entry, idx) =>
        idx === 0
          ? {
              ...entry,
              flavor_id: resolvedFlavorId,
              name: cleanFlavorName,
              base_style: cleanBaseStyle,
            }
          : entry
      )
      return {
        ...existingBreakdown,
        items: updatedItems,
      }
    }

    const mode =
      existingBreakdown?.mode === 'combo' || cleanFlavorName.includes(' + ')
        ? 'combo'
        : 'single'

    return {
      mode,
      items: [
        {
          flavor_id: resolvedFlavorId,
          name: cleanFlavorName,
          base_style: cleanBaseStyle,
          rating,
        },
      ],
    }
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

    const cleanFlavorName = flavorName.trim()
    if (!cleanFlavorName) {
      setErrorMsg('Please enter a flavor name.')
      return
    }

    if (!String(baseStyle || '').trim()) {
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

      const resolvedFlavorId = await resolveFlavorForMaker(
        activeMaker.id,
        cleanFlavorName,
        baseStyle
      )

      let nextLat = null
      let nextLng = null
      if (!isAtHome) {
        const resolvedCoords = await resolveCoordsForMaker(activeMaker)
        if (resolvedCoords) {
          nextLat = resolvedCoords.lat
          nextLng = resolvedCoords.lng
        } else if (hasValidCoords(item.checkin_lat, item.checkin_lng)) {
          nextLat = item.checkin_lat
          nextLng = item.checkin_lng
        }
      }

      const nextBreakdown = buildUpdatedBreakdown(
        resolvedFlavorId,
        cleanFlavorName,
        baseStyle
      )

      const updatePayload = {
        rating,
        flavor_id: resolvedFlavorId,
        flavor_breakdown: nextBreakdown,
        vessel,
        comment: comment.trim() || null,
        tasting_notes: selectedNotes,
        photo_url: nextPhotoUrl,
        is_at_home: isAtHome,
        location_label: isAtHome ? SCOOPD_AT_HOME_LABEL : null,
        checkin_lat: isAtHome ? null : nextLat,
        checkin_lng: isAtHome ? null : nextLng,
      }

      const { error: updateError } = await supabase
        .from('check_ins')
        .update(updatePayload)
        .eq('id', item.id)
        .eq('user_id', userId)

      if (updateError) throw updateError
      onSaved()
      onClose()
    } catch (err) {
      setErrorMsg(err.message)
    } finally {
      setSaving(false)
    }
  }

  const activeMaker = makers.find((m) => m.id === selectedMakerId) || initialMaker
  const activeMakerAddress = isAtHome ? '' : formatStoreAddress(activeMaker)

  return (
    <div className="fixed inset-0 z-[1200] isolate bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="relative z-10 bg-white w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-extrabold text-gray-900">Edit Scoop</h2>
            <p className="text-xs text-pink-600 font-medium">
              {flavorName.trim() || item.flavors?.name} •{' '}
              {activeMaker?.name || item.flavors?.makers?.name}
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
                  ? 'Marked as at home without location coordinates.'
                  : 'Toggle on if you had this scoop at home.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={isAtHome}
              onClick={() => setIsAtHome((prev) => !prev)}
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
                Brand, Parlor, or Homemade
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={selectingHomemade}
                  onClick={handleSelectHomemade}
                  className="px-2.5 py-1 rounded-full bg-gray-50 border border-gray-200 text-[11px] font-bold text-gray-700 hover:bg-gray-100 flex items-center gap-1 transition disabled:opacity-50"
                >
                  {selectingHomemade ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <ChefHat className="w-3 h-3 text-pink-600" />
                  )}
                  <span>{HOMEMADE_MAKER_NAME}</span>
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
                  {!isAtHome && (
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

                {!isAtHome && parlorSearchError && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    {parlorSearchError}
                  </p>
                )}

                {!isAtHome && parlorMatches.length > 0 && (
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

                {!isAtHome && (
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

                <div className={isAtHome ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-3 gap-2'}>
                  <select
                    value={newMakerType}
                    onChange={(e) => setNewMakerType(e.target.value)}
                    className="px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
                  >
                    <option value="parlor">Parlor</option>
                    <option value="packaged_brand">Packaged Brand</option>
                    <option value="both">Both</option>
                  </select>

                  {!isAtHome && (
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
                  onClick={handleCreateMaker}
                  className="w-full py-2 rounded-xl bg-pink-500 text-white text-xs font-semibold"
                >
                  Save & Select Location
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
                      placeholder="Search parlors, brands, or cities..."
                      onFocus={() => setShowMakerDropdown(true)}
                      onChange={(e) => {
                        const val = e.target.value
                        setMakerSearchQuery(val)
                        setShowMakerDropdown(true)
                        const exact = makers.find(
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
                          No matching saved places.
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {!isAtHome && (
                  <div className="px-2.5 py-1.5 rounded-xl bg-gray-50 border border-gray-100 flex items-center gap-1.5 text-[11px] text-gray-600">
                    <MapPin className="w-3.5 h-3.5 text-pink-500 shrink-0" />
                    <span className="truncate">
                      {activeMakerAddress || 'No street address saved for this maker'}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Flavor Name (Required)
              </label>
              <input
                type="text"
                required
                placeholder="e.g., Honey Lavender"
                value={flavorName}
                onChange={(e) => setFlavorName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Style (Required)
              </label>
              <select
                required
                value={baseStyle}
                onChange={(e) => setBaseStyle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white"
              >
                {ICE_CREAM_STYLES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-gray-700">Rating (Required)</label>
              <span className="text-sm font-extrabold text-pink-600">{rating.toFixed(1)} / 5.0 🍦</span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {RATING_VALUES.map((val) => {
                const active = rating === val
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