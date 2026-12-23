import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  Check,
  ChefHat,
  ChevronDown,
  Home,
  Loader2,
  MapPin,
  Navigation,
  Plus,
  Search,
  Sparkles,
  Store,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import { VESSELS, DEFAULT_TASTING_NOTES } from '../constants/iceCreamOptions'
import { formatDistance } from '../lib/parlorSearch'
import {
  getSpotStreet,
  isSameMakerLocation,
  makerTypeNeedsAddress,
  normalizeLocationKey,
} from '../lib/makerMatching'

export const SCOOPD_AT_HOME_LABEL = "Scoop'd at Home!"
export const HOMEMADE_MAKER_NAME = 'Homemade'
export const ADDRESS_REQUIRED_MESSAGE =
  'A parlor needs a street address and city. Tap Find Location to fill them in, or type them if you’re not there.'

export const ACQUISITION_CHANNELS = [
  'in_shop',
  'parlor_takehome',
  'retail',
  'homemade',
]

export const MIN_CHECK_IN_RATING = 0
export const MAX_CHECK_IN_RATING = 5.0
export const RATING_STEP = 0.5

export const TOP_TASTING_NOTES = [
  'Creamy',
  'Rich',
  'Dairy-Free',
  'Dense',
  'Fruity',
]

export function deriveAcquisitionChannel({
  isAtHome = false,
  isHomemade = false,
  hasSourceParlor = false,
} = {}) {
  if (isHomemade) return 'homemade'
  if (!isAtHome) return 'in_shop'
  if (hasSourceParlor) return 'parlor_takehome'
  return 'retail'
}

export function isCheckInAtHome(checkInOrMaker) {
  if (!checkInOrMaker) return false
  if (typeof checkInOrMaker.acquisition_channel === 'string') {
    if (checkInOrMaker.acquisition_channel === 'in_shop') return false
    if (
      checkInOrMaker.acquisition_channel === 'retail' ||
      checkInOrMaker.acquisition_channel === 'parlor_takehome' ||
      checkInOrMaker.acquisition_channel === 'homemade'
    ) {
      return true
    }
  }
  if (typeof checkInOrMaker.is_at_home === 'boolean') {
    return checkInOrMaker.is_at_home
  }
  const label = String(checkInOrMaker.location_label || '')
    .trim()
    .toLowerCase()
  return label === SCOOPD_AT_HOME_LABEL.toLowerCase()
}

export function formatAcquisitionChannelLabel(channel) {
  switch (channel) {
    case 'in_shop':
      return 'In Shop'
    case 'parlor_takehome':
      return 'Parlor Pint'
    case 'retail':
      return 'Grocery / Retail'
    case 'homemade':
      return 'Homemade'
    default:
      return 'In Shop'
  }
}

export function sanitizeRating(value, fallback = 4.0) {
  const numeric = Number(value)
  const fallbackNumeric = Number(fallback)
  const base = Number.isFinite(numeric)
    ? numeric
    : Number.isFinite(fallbackNumeric)
      ? fallbackNumeric
      : 4.0
  const clamped = Math.min(
    MAX_CHECK_IN_RATING,
    Math.max(MIN_CHECK_IN_RATING, base)
  )
  return Math.round(clamped * 2) / 2
}

export function normalizeForMatch(value = '') {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function getDefaultAtHomeVessel() {
  if (VESSELS.includes('Pint')) return 'Pint'
  if (VESSELS.includes('Cup')) return 'Cup'
  return VESSELS[0] || ''
}

export function getUserDisplayName(user) {
  const display = String(user?.display_name || '').trim()
  if (display) return display
  return user?.username ? `@${user.username}` : 'Scooper'
}

export function hasValidCoords(lat, lng) {
  const numLat = Number(lat)
  const numLng = Number(lng)
  return (
    lat !== null &&
    lat !== undefined &&
    lat !== '' &&
    lng !== null &&
    lng !== undefined &&
    lng !== '' &&
    Number.isFinite(numLat) &&
    Number.isFinite(numLng)
  )
}

export function parseCityAndCountry(label, fallbackCountry = '') {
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

export function formatMakerTypeLabel(type) {
  if (type === 'parlor') return 'Parlor'
  if (type === 'packaged_brand') return 'Brand'
  if (type === 'at_home') return 'At Home'
  return 'Parlor & Brand'
}

export function formatStoreAddress(storeOrCheckIn) {
  if (isCheckInAtHome(storeOrCheckIn)) {
    return ''
  }

  const maker =
    storeOrCheckIn?.makers ??
    storeOrCheckIn?.flavors?.makers ??
    storeOrCheckIn ??
    {}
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

  const cityRegionZip = [city, [region, postalCode].filter(Boolean).join(' ')]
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

export function ModalShell({
  title,
  subtitle,
  onClose,
  errorMsg,
  formRef,
  onSubmit,
  footerLabel,
  submittingLabel,
  submitting = false,
  children,
}) {
  return (
    <div className="fixed inset-0 z-[1200] isolate bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="relative z-10 bg-white w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl shadow-xl">
        <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-xs flex items-center justify-between gap-2 px-5 py-3.5 border-b border-gray-100">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-gray-900 leading-tight">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[11px] font-medium text-pink-600 truncate">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          ref={formRef}
          onSubmit={onSubmit}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
        >
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {errorMsg}
            </div>
          )}
          {children}
        </form>

        <div className="sticky bottom-0 z-20 bg-white/95 backdrop-blur-xs px-5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:pb-3.5 border-t border-gray-100">
          <button
            type="button"
            disabled={submitting}
            onClick={() => formRef.current?.requestSubmit()}
            className="w-full py-3 rounded-2xl bg-pink-500 hover:bg-pink-600 text-white font-bold text-sm shadow-sm transition disabled:opacity-50"
          >
            {submitting ? submittingLabel : footerLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export function AtHomeMakerControls({
  isAtHome,
  onToggleAtHome,
  isHomemadeSelected = false,
  selectingHomemade = false,
  onToggleHomemade,
}) {
  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap transition-all duration-200 ease-out">
      <button
        type="button"
        role="switch"
        aria-checked={isAtHome}
        onClick={onToggleAtHome}
        title={
          isAtHome
            ? `${SCOOPD_AT_HOME_LABEL} (click to switch back to parlor/store)`
            : "Mark as Scoop'd at Home"
        }
        className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all duration-200 flex items-center gap-1 ${
          isAtHome
            ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
            : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
        }`}
      >
        <Home className="w-3 h-3 shrink-0" />
        <span>At Home</span>
      </button>

      {onToggleHomemade && (
        <div
          className={`overflow-hidden transition-all duration-200 ease-out ${
            isAtHome
              ? 'max-w-32 opacity-100 translate-x-0'
              : 'max-w-0 opacity-0 -translate-x-2 pointer-events-none'
          }`}
        >
          <button
            type="button"
            role="switch"
            aria-checked={isHomemadeSelected}
            aria-hidden={!isAtHome}
            tabIndex={isAtHome ? 0 : -1}
            disabled={selectingHomemade}
            onClick={onToggleHomemade}
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all duration-200 flex items-center gap-1 whitespace-nowrap disabled:opacity-50 ${
              isHomemadeSelected
                ? 'bg-pink-500 text-white border-pink-500 shadow-2xs'
                : 'border-dashed border-pink-300 bg-pink-50/40 text-pink-700 hover:bg-pink-50'
            }`}
          >
            {selectingHomemade ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <ChefHat className="w-3 h-3 shrink-0" />
            )}
            <span>DIY?</span>
          </button>
        </div>
      )}
    </div>
  )
}

export function AcquisitionChannelControls({
  isAtHome,
  isHomemadeSelected,
  acquisitionChannel,
  onChangeChannel,
  makers = [],
  selectedMakerId = '',
  sourceMakerId = '',
  onChangeSourceMakerId,
}) {
  const parlorMakers = useMemo(() => {
    const seenIds = new Set()
    return (makers || []).filter((m) => {
      if (!m?.id || seenIds.has(m.id)) return false
      if (
        (m.type === 'parlor' || m.type === 'both') &&
        m.name?.trim().toLowerCase() !== HOMEMADE_MAKER_NAME.toLowerCase()
      ) {
        seenIds.add(m.id)
        return true
      }
      return false
    })
  }, [makers])

  if (!isAtHome || isHomemadeSelected) return null

  const activeChannel =
    acquisitionChannel === 'parlor_takehome' ? 'parlor_takehome' : 'retail'

  return (
    <div className="mt-2 p-2.5 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] font-bold text-amber-950 flex items-center gap-1">
          <Store className="w-3 h-3 text-amber-700 shrink-0" />
          <span>How did you get this pint?</span>
        </span>
        <div className="inline-flex rounded-full bg-white p-0.5 border border-amber-200">
          <button
            type="button"
            onClick={() => onChangeChannel('retail')}
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition ${
              activeChannel === 'retail'
                ? 'bg-amber-500 text-white'
                : 'text-amber-900 hover:bg-amber-50'
            }`}
          >
            Grocery / Retail
          </button>
          <button
            type="button"
            onClick={() => onChangeChannel('parlor_takehome')}
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition ${
              activeChannel === 'parlor_takehome'
                ? 'bg-amber-500 text-white'
                : 'text-amber-900 hover:bg-amber-50'
            }`}
          >
            From a Parlor
          </button>
        </div>
      </div>

      {activeChannel === 'parlor_takehome' && onChangeSourceMakerId && (
        <div className="space-y-1">
          <label className="block text-[10px] font-semibold text-amber-900">
            Bought from a different shop?{' '}
            <span className="font-normal text-amber-700">
              (leave blank if same as maker)
            </span>
          </label>
          <select
            value={sourceMakerId || ''}
            onChange={(e) => onChangeSourceMakerId(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-xl border border-amber-200 bg-white text-xs text-gray-800"
          >
            <option value="">Same as maker (default)</option>
            {parlorMakers
              .filter((m) => m.id !== selectedMakerId)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.city || m.address
                    ? ` (${[m.address, m.city].filter(Boolean).join(', ')})`
                    : ''}
                </option>
              ))}
          </select>
        </div>
      )}
    </div>
  )
}

export function MakerToolbar({
  isAtHome,
  showNearbyPicker,
  onFindNearMe,
  onToggleAtHome,
  isHomemadeSelected,
  selectingHomemade,
  onToggleHomemade,
  showNewMaker,
  onToggleNewMaker,
}) {
  return (
    <div className="space-y-1.5 mb-1.5">
      <label className="block text-xs font-semibold text-gray-700">
        {isAtHome ? 'Brand or DIY Maker' : 'Brand, Parlor, or DIY'}
      </label>
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap sm:overflow-visible">
        <button
          type="button"
          data-tour="find-near-me"
          aria-pressed={showNearbyPicker}
          onClick={onFindNearMe}
          className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold border flex items-center gap-1 transition-all duration-200 ${
            showNearbyPicker
              ? 'bg-pink-500 text-white border-pink-500 shadow-2xs'
              : 'border-dashed border-pink-300 bg-pink-50/40 text-pink-700 hover:bg-pink-50'
          }`}
        >
          <Navigation className="w-3 h-3" />
          <span>{showNearbyPicker ? 'Hide Nearby' : 'Find Near Me'}</span>
        </button>

        <AtHomeMakerControls
          isAtHome={isAtHome}
          onToggleAtHome={onToggleAtHome}
          isHomemadeSelected={isHomemadeSelected}
          selectingHomemade={selectingHomemade}
          onToggleHomemade={onToggleHomemade}
        />

        <button
          type="button"
          onClick={onToggleNewMaker}
          className="shrink-0 ml-auto text-xs font-semibold text-pink-600 flex items-center gap-0.5 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" /> {showNewMaker ? 'Cancel' : 'Add New'}
        </button>
      </div>
    </div>
  )
}

export function NearbyParlorsPicker({
  parlors,
  makers,
  loading,
  error,
  selectingSpotId,
  nameFilter = '',
  onPickParlor,
  onClose = null,
}) {
  const allParlors = Array.isArray(parlors) ? parlors : []
  const filterKey = normalizeForMatch(nameFilter)
  const nameMatches = filterKey
    ? allParlors.filter((p) => normalizeForMatch(p.name).includes(filterKey))
    : []
  const safeParlors = nameMatches.length > 0 ? nameMatches : allParlors

  return (
    <div className="mb-2.5 p-3 rounded-2xl bg-pink-50/70 border border-pink-200 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-extrabold text-pink-900">
          Scoops Near You
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] font-semibold text-gray-500 hover:text-gray-700"
          >
            Close
          </button>
        )}
      </div>

      {loading ? (
        <div className="py-3 flex items-center justify-center gap-2 text-xs text-pink-700">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Scanning parlors near your GPS...</span>
        </div>
      ) : error ? (
        <p className="text-xs text-red-600">{error}</p>
      ) : (
        <div className="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
          {safeParlors.slice(0, 12).map((spot) => {
            const spotAddress = getSpotStreet(spot) || null
            const spotLat = spot.lat
            const spotLng = spot.lng ?? spot.lon
            const candidate = {
              name: spot.name,
              address: spotAddress,
              city: spot.city || null,
              country: spot.country || null,
              lat: hasValidCoords(spotLat, spotLng) ? Number(spotLat) : null,
              lng: hasValidCoords(spotLat, spotLng) ? Number(spotLng) : null,
            }
            const alreadySaved = (makers || []).some((m) =>
              isSameMakerLocation(m, candidate)
            )
            return (
              <button
                key={spot.id}
                type="button"
                disabled={selectingSpotId === spot.id}
                onClick={() => onPickParlor(spot)}
                className="w-full text-left p-2.5 rounded-xl bg-white border border-pink-100 hover:border-pink-300 hover:bg-pink-50/50 transition flex items-center justify-between gap-2 disabled:opacity-50"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-gray-900 truncate">
                    {spot.name}
                  </p>
                  <p className="text-[11px] text-gray-500 truncate">
                    {spotAddress
                      ? spot.address || spotAddress
                      : 'Address missing, tap to add it'}
                  </p>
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
                        : '+ Add'}
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function MakerCombobox({
  makers,
  filteredMakers,
  catalogSuggestions = [],
  resolvingBrand = false,
  selectedMakerId,
  searchQuery,
  isOpen,
  isAtHome,
  showClearButton = false,
  showRichMeta = false,
  scoopCounts = {},
  didYouMeanMakers = [],
  didYouMeanDismissed = false,
  onDismissDidYouMean,
  onOpenChange,
  onQueryChange,
  onClear,
  onSelectMaker,
  onSelectCatalogBrand,
  onStartNewMaker,
  homemadeHelperText = '',
  footerAddress = '',
}) {
  const containerRef = useRef(null)

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        onOpenChange(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [onOpenChange])

  return (
    <div className="space-y-1.5">
      <div ref={containerRef} className="relative">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            placeholder={
              isAtHome
                ? 'Search saved brands or Homemade...'
                : 'Search parlors, brands, or cities...'
            }
            onFocus={() => onOpenChange(true)}
            onChange={(e) => onQueryChange(e.target.value)}
            className={`w-full pl-9 ${
              showClearButton ? 'pr-14 py-2.5' : 'pr-9 py-2'
            } rounded-xl border border-gray-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-pink-400`}
          />
          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {showClearButton && searchQuery && onClear && (
              <button
                type="button"
                title="Clear search"
                onClick={onClear}
                className="p-1 text-gray-400 hover:text-gray-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              tabIndex={-1}
              onClick={() => onOpenChange(!isOpen)}
              className="p-1 text-gray-400 hover:text-gray-600"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isOpen && (
          <div
            className={`absolute left-0 right-0 z-30 mt-1 ${
              showRichMeta ? 'max-h-60' : 'max-h-48'
            } overflow-y-auto rounded-2xl border border-pink-200 bg-white shadow-xl divide-y divide-pink-50 text-xs`}
          >
            {!didYouMeanDismissed && didYouMeanMakers.length > 0 && (
              <div className="px-3.5 py-2 bg-amber-50/90 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>Did you mean?</span>
                  </p>
                  {onDismissDidYouMean && (
                    <button
                      type="button"
                      onClick={onDismissDidYouMean}
                      className="px-2 py-0.5 rounded-full bg-white border border-amber-300 hover:bg-amber-100 text-[10px] font-extrabold text-amber-900 transition shrink-0"
                    >
                      I got it right!
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {didYouMeanMakers.map((sug) => {
                    const { address: normAddr, city: normCity } =
                      normalizeLocationKey(sug)
                    const loc =
                      [sug.address, sug.city, sug.country]
                        .filter(Boolean)
                        .join(', ') ||
                      [normAddr, normCity].filter(Boolean).join(', ')
                    return (
                      <button
                        key={sug.id}
                        type="button"
                        onClick={() => onSelectMaker(sug)}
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

            {catalogSuggestions.length > 0 && onSelectCatalogBrand && (
              <div className="px-3.5 py-2 bg-pink-50/50 space-y-1.5">
                <p className="text-[10px] font-extrabold uppercase tracking-wide text-pink-700">
                  {resolvingBrand ? 'Adding brand...' : 'Suggested Brands'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {catalogSuggestions.map((entry) => (
                    <button
                      key={entry.name}
                      type="button"
                      disabled={resolvingBrand}
                      onClick={() => onSelectCatalogBrand(entry)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-pink-200 hover:bg-pink-50 text-xs font-bold text-gray-900 transition disabled:opacity-50"
                    >
                      + {entry.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {filteredMakers.length > 0 ? (
              filteredMakers.map((m) => {
                const isSelected = m.id === selectedMakerId
                const addrText = isAtHome ? '' : formatStoreAddress(m)
                const scoopCount = scoopCounts[m.id] || 0
                const isBranch = Boolean(m.parent_maker_id)
                const branchLabel = isBranch
                  ? [m.city, m.address].filter(Boolean).join(' • ') || 'Branch'
                  : ''

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMaker(m)}
                    className={`w-full text-left px-3.5 ${
                      showRichMeta ? 'py-2.5' : 'py-2'
                    } hover:bg-pink-50/70 transition flex items-start justify-between gap-2 ${
                      isSelected ? 'bg-pink-50/60' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      {showRichMeta ? (
                        <>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-extrabold text-gray-900 truncate">
                              {m.name}
                            </span>
                            <span className="px-1.5 py-0.5 rounded-full bg-gray-100 text-[10px] font-bold text-gray-600 shrink-0">
                              {formatMakerTypeLabel(m.type)}
                            </span>
                            {isBranch && (
                              <span className="px-1.5 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-bold text-pink-700 shrink-0">
                                Branch
                              </span>
                            )}
                            <span className="text-[10px] font-semibold text-pink-600 shrink-0">
                              {scoopCount}{' '}
                              {scoopCount === 1 ? 'scoop' : 'scoops'}
                            </span>
                          </div>
                          {addrText ? (
                            <p className="text-[11px] text-gray-500 truncate mt-0.5">
                              {addrText}
                            </p>
                          ) : (
                            !isAtHome &&
                            branchLabel && (
                              <p className="text-[11px] text-gray-500 truncate mt-0.5">
                                {branchLabel}
                              </p>
                            )
                          )}
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5">
                            <p className="font-extrabold text-gray-900 truncate">
                              {m.name}
                            </p>
                            {!isAtHome && isBranch && (
                              <span className="px-1.5 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-bold text-pink-700 shrink-0">
                                Branch
                              </span>
                            )}
                          </div>
                          {(addrText || (!isAtHome && branchLabel)) && (
                            <p className="text-[11px] text-gray-500 truncate">
                              {addrText || branchLabel}
                            </p>
                          )}
                        </>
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
                {showRichMeta
                  ? `No saved ${isAtHome ? 'brands' : 'locations'} matching "${searchQuery.trim()}".`
                  : `No matching saved ${isAtHome ? 'brands' : 'places'}.`}
              </div>
            )}

            {onStartNewMaker && (
              <button
                type="button"
                onClick={() => onStartNewMaker(searchQuery)}
                className="w-full text-left px-3.5 py-2.5 bg-pink-50/40 hover:bg-pink-50 text-pink-700 font-bold flex items-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {searchQuery.trim()
                    ? `Add "${searchQuery.trim()}"`
                    : 'Add a new Brand or Parlor'}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {homemadeHelperText && (
        <p className="text-[11px] text-amber-800 bg-amber-50/70 border border-amber-200/80 rounded-xl px-2.5 py-1.5">
          {homemadeHelperText}
        </p>
      )}

      {!isAtHome && footerAddress && (
        <div className="px-2.5 py-1.5 rounded-xl bg-gray-50 border border-gray-100 flex items-center gap-1.5 text-[11px] text-gray-600">
          <MapPin className="w-3.5 h-3.5 text-pink-500 shrink-0" />
          <span className="truncate">{footerAddress}</span>
        </div>
      )}
    </div>
  )
}

export function NewMakerForm({
  isAtHome,
  name,
  type,
  address,
  city,
  country,
  finder,
  selectingSpotId = null,
  submitting = false,
  submitLabel = 'Save Brand / Parlor',
  namePlaceholder = 'Brand or parlor name',
  didYouMeanMakers = [],
  didYouMeanDismissed = false,
  onDismissDidYouMean,
  onSelectDidYouMean,
  onNameChange,
  onTypeChange,
  onAddressChange,
  onCityChange,
  onCountryChange,
  onSearch,
  onPickMatch,
  onFindCurrentAddress,
  onSubmit,
  onConfirmNew,
  onConfirmAddress,
  cityDropdownRef,
  showCityDropdown = false,
  onCityFocus,
  citySuggestions = [],
  loadingCitySuggestions = false,
  onPickCitySuggestion,
}) {
  const needsAddress = makerTypeNeedsAddress(type)
  const {
    matches,
    searching,
    locating,
    message,
    hasSearched,
    customOpen,
    duplicates,
    addressUnknown,
  } = finder
  // Find it first; typing in a parlor by hand is the last resort
  const isFinding = needsAddress && !customOpen
  const showLocationControls = needsAddress && customOpen

  return (
    <div className="p-3 rounded-2xl bg-pink-50/60 border border-pink-100 space-y-2.5">
      {needsAddress && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold text-pink-900">
            {customOpen ? 'Add a parlor yourself' : 'Search by name'}
          </span>
          {customOpen && (
            <button
              type="button"
              onClick={() => finder.openCustom(false)}
              className="text-[11px] font-semibold text-gray-500 hover:text-gray-700"
            >
              Back to search
            </button>
          )}
        </div>
      )}
      <div className="flex gap-1.5">
        <input
          type="text"
          placeholder={isFinding ? 'Parlor name (and city)' : namePlaceholder}
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            // Enter would otherwise post the whole scoop
            e.preventDefault()
            if (isFinding && !searching) onSearch()
          }}
          className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-gray-200 bg-white text-sm"
        />
        {isFinding && (
          <button
            type="button"
            disabled={searching}
            onClick={onSearch}
            className="px-3 py-2 rounded-xl bg-white border border-pink-200 hover:bg-pink-50 text-pink-700 text-xs font-bold flex items-center gap-1 shrink-0 disabled:opacity-50"
          >
            {searching ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Search className="w-3.5 h-3.5" />
            )}
            <span>Search</span>
          </button>
        )}
      </div>

      {!duplicates &&
        !didYouMeanDismissed &&
        didYouMeanMakers.length > 0 &&
        onSelectDidYouMean && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Did you mean a saved maker?</span>
              </p>
              {onDismissDidYouMean && (
                <button
                  type="button"
                  onClick={onDismissDidYouMean}
                  className="px-2 py-0.5 rounded-full bg-white border border-amber-300 hover:bg-amber-100 text-[10px] font-extrabold text-amber-900 transition shrink-0"
                >
                  I got it right!
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {didYouMeanMakers.map((sug) => {
                const loc = [sug.address, sug.city, sug.country]
                  .filter(Boolean)
                  .join(', ')
                return (
                  <button
                    key={sug.id}
                    type="button"
                    onClick={() => onSelectDidYouMean(sug)}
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

      {needsAddress && message && (
        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
          {message}
        </p>
      )}

      {isFinding && matches.length > 0 && (
        <div className="rounded-xl border border-pink-200 bg-white divide-y divide-pink-100 max-h-44 overflow-y-auto">
          {matches.map((match) => (
            <button
              key={match.id}
              type="button"
              disabled={selectingSpotId === match.id}
              onClick={() => onPickMatch(match)}
              className="w-full text-left px-3 py-2 hover:bg-pink-50/60 transition flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-gray-900 truncate">
                  {match.name}
                </p>
                <p className="text-[11px] text-gray-600 truncate">
                  {match.previewText}
                </p>
              </div>
              <span className="text-[10px] font-bold text-pink-600 shrink-0 pt-0.5">
                {match.sourceLabel}
              </span>
            </button>
          ))}
        </div>
      )}

      {isFinding && hasSearched && !searching && (
        <button
          type="button"
          onClick={() => finder.openCustom()}
          className="w-full text-left text-xs text-gray-600"
        >
          Can’t find it?{' '}
          <span className="font-bold text-pink-600">Add it yourself</span>
        </button>
      )}

      {showLocationControls && (
        <button
          type="button"
          disabled={locating}
          onClick={onFindCurrentAddress}
          className="w-full py-2 rounded-xl bg-white border border-pink-300 hover:bg-pink-50 text-pink-700 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          {locating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Navigation className="w-3.5 h-3.5" />
          )}
          <span>{locating ? 'Finding your address...' : 'Find Location'}</span>
        </button>
      )}

      {showLocationControls && (
        <input
          type="text"
          placeholder="Street address"
          value={address}
          onChange={(e) => onAddressChange(e.target.value)}
          className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs"
        />
      )}

      <div
        className={
          showLocationControls
            ? 'grid grid-cols-3 gap-2'
            : 'grid grid-cols-1 gap-2'
        }
      >
        <select
          value={type}
          onChange={(e) => onTypeChange(e.target.value)}
          className="px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
        >
          {!isAtHome && <option value="parlor">Parlor</option>}
          <option value="packaged_brand">Packaged Brand</option>
          <option value="both">Parlor &amp; Brand</option>
        </select>

        {showLocationControls && (
          <>
            <div ref={cityDropdownRef} className="relative">
              <input
                type="text"
                placeholder="City"
                value={city}
                onFocus={onCityFocus}
                onChange={(e) => onCityChange(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
              />

              {cityDropdownRef &&
                showCityDropdown &&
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
                          onClick={() => onPickCitySuggestion?.(sug)}
                          className="w-full text-left px-3 py-1.5 hover:bg-pink-50 transition"
                        >
                          <p className="font-bold text-gray-900 truncate">
                            {sug.city}
                          </p>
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
              value={country}
              onChange={(e) => onCountryChange(e.target.value)}
              className="px-2.5 py-2 rounded-xl border border-gray-200 bg-white text-xs"
            />
          </>
        )}
      </div>

      {duplicates && (
        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
          <p className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>
              {duplicates.isExact
                ? 'This parlor is already in Scoop’d. Tap it to use it.'
                : 'Is it one of these? Tap it to use it.'}
            </span>
          </p>
          {duplicates.matches.map((match) => (
            <button
              key={match.id}
              type="button"
              disabled={selectingSpotId === match.id}
              onClick={() => onPickMatch(match)}
              className="w-full text-left px-3 py-2 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 transition disabled:opacity-50"
            >
              <p className="text-xs font-bold text-gray-900 truncate">
                {match.name}
              </p>
              <p className="text-[11px] text-gray-600 truncate">
                {match.previewText}
              </p>
            </button>
          ))}
          {!duplicates.isExact && (
            <button
              type="button"
              disabled={submitting}
              onClick={onConfirmNew}
              className="w-full py-2 text-xs font-bold text-amber-900 disabled:opacity-50"
            >
              {submitting ? 'Checking & Saving...' : 'No, mine is a different parlor'}
            </button>
          )}
        </div>
      )}

      {showLocationControls && addressUnknown && !duplicates && (
        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
          <p className="text-[11px] font-bold text-amber-900">
            We can’t find that address on the map. Check the spelling, or tap
            Find Location if you’re there now.
          </p>
          <button
            type="button"
            disabled={submitting || locating}
            onClick={onConfirmAddress}
            className="w-full py-2 text-xs font-bold text-amber-900 disabled:opacity-50"
          >
            {submitting ? 'Checking & Saving...' : 'The address is right, save it'}
          </button>
        </div>
      )}

      {!isFinding && !duplicates && !(showLocationControls && addressUnknown) && (
        <button
          type="button"
          disabled={submitting || locating}
          onClick={onSubmit}
          className="w-full py-2 rounded-xl bg-pink-500 text-white text-xs font-semibold disabled:opacity-50"
        >
          {submitting ? 'Checking & Saving...' : submitLabel}
        </button>
      )}
    </div>
  )
}

export function PhotoUploadRow({
  photoFile,
  photoUrl = null,
  onSelectFile,
  onRemovePhoto = null,
  rightMeta = null,
}) {
  const label = photoFile
    ? photoFile.name
    : photoUrl
      ? 'Replace Photo'
      : 'Add Photo'

  return (
    <div className="flex items-center justify-between gap-2 pt-1">
      <label className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-dashed border-gray-300 text-xs font-semibold text-gray-700 cursor-pointer hover:bg-gray-50">
        <Camera className="w-4 h-4 text-pink-500" />
        <span className="truncate max-w-[200px]">{label}</span>
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => onSelectFile(e.target.files?.[0] || null)}
        />
      </label>

      {onRemovePhoto && (photoUrl || photoFile) ? (
        <button
          type="button"
          onClick={onRemovePhoto}
          className="px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 flex items-center gap-1"
        >
          <Trash2 className="w-3.5 h-3.5" /> Remove Photo
        </button>
      ) : (
        rightMeta
      )}
    </div>
  )
}

export function RatingSlider({ label, value, onChange, compact = false }) {
  const safeValue = sanitizeRating(value, 4.0)
  const percent =
    ((safeValue - MIN_CHECK_IN_RATING) /
      (MAX_CHECK_IN_RATING - MIN_CHECK_IN_RATING)) *
    100

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span
          className={
            compact
              ? 'text-[11px] font-semibold text-gray-600'
              : 'text-xs font-semibold text-gray-700'
          }
        >
          {label}
        </span>
        <span
          className={
            compact
              ? 'text-xs font-extrabold text-pink-600'
              : 'text-sm font-extrabold text-pink-600'
          }
        >
          {safeValue.toFixed(1)} / 5.0 🍦
        </span>
      </div>
      <input
        type="range"
        min={MIN_CHECK_IN_RATING}
        max={MAX_CHECK_IN_RATING}
        step={RATING_STEP}
        value={safeValue}
        onChange={(e) => onChange(sanitizeRating(e.target.value, safeValue))}
        style={{
          background: `linear-gradient(to right, #ec4899 0%, #ec4899 ${percent}%, #f3f4f6 ${percent}%, #f3f4f6 100%)`,
        }}
        className="w-full h-2 rounded-lg appearance-none cursor-pointer accent-pink-500"
      />
      <div className="flex items-center justify-between text-[10px] font-semibold text-gray-400 px-0.5">
        <span>0.0</span>
        <span>2.5</span>
        <span>5.0</span>
      </div>
    </div>
  )
}

export function TastingNotesPicker({
  selectedNotes,
  onToggleNote,
  onAddCustomNote,
}) {
  const [showAllNotes, setShowAllNotes] = useState(false)
  const [customNote, setCustomNote] = useState('')

  const visibleNotes = useMemo(() => {
    const topSet = new Set(TOP_TASTING_NOTES.map((n) => n.toLowerCase()))

    if (showAllNotes) {
      const extras = [...DEFAULT_TASTING_NOTES, ...selectedNotes].filter(
        (note) => !topSet.has(String(note).toLowerCase())
      )
      return Array.from(new Set([...TOP_TASTING_NOTES, ...extras]))
    }

    const pinnedExtras = selectedNotes.filter(
      (note) => !topSet.has(String(note).toLowerCase())
    )
    return Array.from(new Set([...TOP_TASTING_NOTES, ...pinnedExtras]))
  }, [selectedNotes, showAllNotes])

  const hasMoreNotes = useMemo(() => {
    const topSet = new Set(TOP_TASTING_NOTES.map((n) => n.toLowerCase()))
    return [...DEFAULT_TASTING_NOTES, ...selectedNotes].some(
      (note) => !topSet.has(String(note).toLowerCase())
    )
  }, [selectedNotes])

  function handleKeyDown(e) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const clean = customNote.trim()
    if (!clean) return
    onAddCustomNote(clean)
    setCustomNote('')
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-gray-700">
          Tasting Notes{' '}
          <span className="text-gray-400 font-normal">(optional)</span>
        </label>
        {hasMoreNotes && (
          <button
            type="button"
            onClick={() => setShowAllNotes((prev) => !prev)}
            className="text-[11px] font-bold text-pink-600 hover:text-pink-700"
          >
            {showAllNotes ? 'Fewer notes' : '+ More notes'}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {visibleNotes.map((note) => {
          const active = selectedNotes.includes(note)
          return (
            <button
              key={note}
              type="button"
              onClick={() => onToggleNote(note)}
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

      <input
        type="text"
        placeholder="Type a custom note and press Enter..."
        value={customNote}
        onChange={(e) => setCustomNote(e.target.value)}
        onKeyDown={handleKeyDown}
        className="w-full px-3 py-1.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-pink-400"
      />
    </div>
  )
}

export function FriendTagPicker({
  candidates,
  selectedUsers,
  onChangeSelectedUsers,
}) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    function handleOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  const filtered = useMemo(() => {
    const selectedIds = new Set(selectedUsers.map((u) => u.id))
    const q = query.trim().toLowerCase()
    return candidates
      .filter((u) => !selectedIds.has(u.id))
      .filter((u) => {
        if (!q) return true
        return (
          String(u.display_name || '').toLowerCase().includes(q) ||
          String(u.username || '').toLowerCase().includes(q)
        )
      })
  }, [candidates, selectedUsers, query])

  return (
    <div ref={containerRef} className="space-y-1.5">
      <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700">
        <UserPlus className="w-3.5 h-3.5 text-pink-500" />
        <span>Tag Friends</span>
      </label>

      {selectedUsers.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedUsers.map((u) => {
            const label = getUserDisplayName(u)
            return (
              <span
                key={u.id}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-xs font-bold text-pink-700"
              >
                <span>{label}</span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeSelectedUsers(
                      selectedUsers.filter((item) => item.id !== u.id)
                    )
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
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
          }}
          placeholder="Search mutual followers..."
          className="w-full px-3 py-2 rounded-xl border border-gray-200 text-xs bg-white focus:outline-none focus:ring-2 focus:ring-pink-400"
        />

        {open && (
          <div className="absolute left-0 right-0 z-30 mt-1 max-h-36 overflow-y-auto rounded-xl border border-pink-200 bg-white shadow-lg divide-y divide-pink-50 text-xs">
            {filtered.length > 0 ? (
              filtered.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    onChangeSelectedUsers([...selectedUsers, u])
                    setQuery('')
                    setOpen(false)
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
                {candidates.length === 0
                  ? 'No mutual followers yet.'
                  : 'No matching mutual followers.'}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}