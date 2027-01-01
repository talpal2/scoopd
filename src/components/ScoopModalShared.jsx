import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Camera,
  Check,
  ChefHat,
  ChevronDown,
  Download,
  Home,
  Images,
  Loader2,
  MapPin,
  MilkOff,
  Navigation,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { DAIRY_FREE_NOTE, DEFAULT_TASTING_NOTES, VESSELS } from '../constants/iceCreamOptions'
import { suggestTastingNotes } from '../lib/flavorNotes'
import { addTypedNote, dedupeNotes, getNoteKey } from '../lib/tastingNotes'
import { formatDistance } from '../lib/distanceUnits'
import {
  getSpotStreet,
  isSameMakerLocation,
  makerTypeNeedsAddress,
  normalizeLocationKey,
} from '../lib/makerMatching'
import { normalizeForMatch } from '../lib/normalizeForMatch'
import { searchMakers } from '../lib/shopSearch'
import { HOMEMADE_MAKER_NAME, SCOOPD_AT_HOME_LABEL, formatStoreAddress, isCheckInAtHome } from '../lib/checkInPlace'
import { RatingScoop } from './FlavorDisplay'
import { ReportShopLink } from './ReportModal'
import { getSavePhotoWay, isFromIPhoneCamera, isPhoneOrTablet, savePhotoToPhone } from '../lib/savePhoto'
import { leaveSmoothly } from '../lib/leaveSmoothly'

export { HOMEMADE_MAKER_NAME, SCOOPD_AT_HOME_LABEL, formatStoreAddress, isCheckInAtHome }

export const ADDRESS_REQUIRED_MESSAGE =
  'A shop needs a street address and city. Tap Find Location to fill them in, or type them if you’re not there.'

export const ACQUISITION_CHANNELS = [
  'in_shop',
  'parlor_takehome',
  'retail',
  'homemade',
]

export const MIN_CHECK_IN_RATING = 0
export const MAX_CHECK_IN_RATING = 5.0
export const RATING_STEP = 0.5

// Shown when the flavor names give no clue about what to suggest
export const TOP_TASTING_NOTES = [
  'Creamy',
  'Rich',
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

export function formatAcquisitionChannelLabel(channel) {
  switch (channel) {
    case 'in_shop':
      return 'In Shop'
    case 'parlor_takehome':
      return 'Shop Pint'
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

/** The average of the flavors' own ratings, to the nearest half. */
export function getAverageOfFlavors(flavors) {
  const ratings = flavors.map((flavor) => sanitizeRating(flavor.rating))
  return sanitizeRating(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length)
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

/** A pint at home from a shop came from that shop unless they say otherwise. */
export function isShop(maker) {
  return Boolean(maker?.address) && maker.type !== 'packaged_brand'
}

export function formatMakerTypeLabel(type) {
  if (type === 'packaged_brand') return 'Brand'
  if (type === 'at_home') return 'At Home'
  return 'Shop'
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
    <div ref={leaveSmoothly} className="dialog-backdrop card-space fixed inset-0 z-[1200] isolate bg-black/40 flex items-center justify-center">
      <div className="relative z-10 bg-white w-full max-w-lg max-h-full flex flex-col overflow-hidden rounded-3xl shadow-xl">
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div className="min-w-0">
            <h2 className="sheet-title">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-[13px] text-muted truncate">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="sheet-close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          ref={formRef}
          onSubmit={onSubmit}
          className="flex-1 overflow-y-auto px-5 pt-1 pb-5 space-y-5"
        >
          {errorMsg && (
            <div className="notice-error">
              {errorMsg}
            </div>
          )}
          {children}
        </form>

        <div className="bg-white px-5 py-3.5 shadow-[0_-1px_0_var(--color-line)]">
          <button
            type="button"
            disabled={submitting}
            onClick={() => formRef.current?.requestSubmit()}
            className="btn-primary w-full h-12 text-base"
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
        className={`chip ${
          isAtHome ? 'chip-on' : ''
        }`}
      >
        <Home className="w-4 h-4 shrink-0" />
        <span>At home</span>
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
            className={`chip ${
              isHomemadeSelected
                ? 'chip-on'
                : ''
            }`}
          >
            {selectingHomemade ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ChefHat className="w-4 h-4 shrink-0" />
            )}
            <span>DIY?</span>
          </button>
        </div>
      )}
    </div>
  )
}

const MAX_SOURCE_SHOPS = 5

/** Which shop a brand's pint was bought at. Lists shops only once a name is typed. */
function SourceShopSearch({ shops, sourceMakerId, onChange }) {
  const [query, setQuery] = useState('')
  const picked = shops.find((shop) => shop.id === sourceMakerId)

  if (picked) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-cream px-4 py-2.5">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-ink truncate">
            Bought at {picked.name}
          </p>
          <p className="text-[13px] text-muted truncate">
            {formatStoreAddress(picked)}
          </p>
        </div>
        <button
          type="button"
          aria-label="Remove this shop"
          onClick={() => onChange('')}
          className="p-1 text-muted hover:text-ink"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    )
  }

  const matches = query.trim()
    ? searchMakers(shops, query, formatMakerTypeLabel).slice(0, MAX_SOURCE_SHOPS)
    : []
  return (
    <div className="space-y-1.5">
      <input
        type="text"
        value={query}
        placeholder="Which shop? (optional)"
        aria-label="Which shop did you buy it at? Optional"
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          // Enter would otherwise post the whole scoop
          if (e.key === 'Enter') e.preventDefault()
        }}
        className="field"
      />
      {query.trim() && (
        <div className="rounded-2xl bg-white ring-1 ring-black/5 divide-y divide-line overflow-hidden">
          {matches.map((shop) => (
            <button
              key={shop.id}
              type="button"
              onClick={() => {
                onChange(shop.id)
                setQuery('')
              }}
              className="w-full text-left px-4 py-2.5 hover:bg-cream transition"
            >
              <p className="text-[15px] font-semibold text-ink truncate">{shop.name}</p>
              <p className="text-[13px] text-muted truncate">{formatStoreAddress(shop)}</p>
            </button>
          ))}
          {matches.length === 0 && (
            <p className="px-4 py-2.5 text-sm text-muted">
              No shops found. You can leave this blank.
            </p>
          )}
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
  disabled = false,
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
  // A shop's own pint came from that shop. Only a brand's pint can come from
  // another one, or a scoop that already says so
  const pickedShop = parlorMakers.some((m) => m.id === selectedMakerId)
  const asksWhichShop =
    activeChannel === 'parlor_takehome' &&
    (sourceMakerId || (selectedMakerId && !pickedShop))

  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="field-label">
          <span>How did you get this pint?</span>
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeChannel('retail')}
            className={`chip ${
              activeChannel === 'retail'
                ? 'chip-on'
                : ''
            }`}
          >
            Grocery store
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChangeChannel('parlor_takehome')}
            className={`chip ${
              activeChannel === 'parlor_takehome'
                ? 'chip-on'
                : ''
            }`}
          >
            From a shop
          </button>
        </div>
      </div>

      {asksWhichShop && (
        <SourceShopSearch
          shops={parlorMakers}
          sourceMakerId={sourceMakerId}
          onChange={onChangeSourceMakerId}
        />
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
  onCancelNewMaker,
  hideFindNearMe = false,
}) {
  return (
    <div className="space-y-2 mb-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="field-label">
          {isAtHome ? 'Brand or shop' : 'Shop'}
        </span>
        {showNewMaker && (
          <button type="button" onClick={onCancelNewMaker} className="btn-text">
            Cancel
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!hideFindNearMe && (
          <button
            type="button"
            data-tour="find-near-me"
            aria-pressed={showNearbyPicker}
            onClick={onFindNearMe}
            className={`chip ${
              showNearbyPicker ? 'chip-on' : ''
            }`}
          >
            <Navigation className="w-4 h-4" />
            <span>{showNearbyPicker ? 'Hide nearby' : 'Find near me'}</span>
          </button>
        )}

        <AtHomeMakerControls
          isAtHome={isAtHome}
          onToggleAtHome={onToggleAtHome}
          isHomemadeSelected={isHomemadeSelected}
          selectingHomemade={selectingHomemade}
          onToggleHomemade={onToggleHomemade}
        />
      </div>
    </div>
  )
}

const CLOSEST_SHOPS_SHOWN = 3

/** The closest shops as buttons, so logging at the shop needs no searching. */
export function ClosestShops({
  spots,
  loading,
  selectingSpotId,
  onPick,
  onShowMore,
}) {
  return (
    <div data-tour="find-near-me" className="mb-3 space-y-2">
      <p className="text-[13px] text-muted">Closest to you</p>
      {loading && spots.length === 0 ? (
        <p className="py-2 flex items-center gap-2 text-sm text-muted">
          <Loader2 className="w-4 h-4 animate-spin" /> Looking around you...
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {spots.slice(0, CLOSEST_SHOPS_SHOWN).map((spot) => (
            <button
              key={spot.id}
              type="button"
              disabled={selectingSpotId !== null}
              onClick={() => onPick(spot)}
              className="chip max-w-full"
            >
              {selectingSpotId === spot.id && (
                <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
              )}
              <span className="truncate">{spot.name}</span>
              <span className="shrink-0 font-normal text-muted">
                {formatDistance(spot.distanceMeters)}
              </span>
            </button>
          ))}
          {spots.length > CLOSEST_SHOPS_SHOWN && (
            <button type="button" onClick={onShowMore} className="btn-text px-2">
              See more
            </button>
          )}
        </div>
      )}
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
    <div className="mb-3 rounded-2xl bg-cream px-4 py-3 space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-ink">
          Near you
        </span>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-[13px] font-medium text-muted hover:text-ink"
          >
            Close
          </button>
        )}
      </div>

      {loading && allParlors.length === 0 ? (
        <div className="py-3 flex items-center justify-center gap-2 text-sm text-muted">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Looking for shops near you...</span>
        </div>
      ) : error ? (
        <p className="text-sm text-red-700">{error}</p>
      ) : (
        <div className="max-h-52 overflow-y-auto divide-y divide-black/5">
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
                className="w-full text-left py-2.5 transition flex items-center justify-between gap-3 disabled:opacity-50"
              >
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-ink truncate">
                    {spot.name}
                  </p>
                  <p className="text-[13px] text-muted truncate">
                    {spotAddress
                      ? spot.address || spotAddress
                      : 'Address missing, tap to add it'}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <span className="block text-[13px] tabular-nums text-muted">
                    {formatDistance(spot.distanceMeters)}
                  </span>
                  <span className="text-[13px] font-semibold text-berry">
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

/**
 * A shop from the map that isn't saved yet. Looks like the saved ones on purpose:
 * whether a shop is saved makes no difference to the person. Picking it saves it.
 */
function MapShopRow({ spot, adding, disabled, onPick }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onPick(spot)}
      className="w-full text-left px-4 py-2.5 hover:bg-cream transition flex items-start justify-between gap-2 disabled:opacity-50"
    >
      <div className="min-w-0">
        <p className="text-[15px] font-semibold text-ink truncate">{spot.name}</p>
        <p className="text-[13px] text-muted">
          {adding
            ? 'Selecting...'
            : [getSpotStreet(spot), spot.city, spot.region].filter(Boolean).join(', ')}
        </p>
      </div>
      <ShopDistance meters={spot.distanceMeters} />
    </button>
  )
}

/** How far a shop is from the person, or nothing when we don't know. */
function ShopDistance({ meters }) {
  if (meters == null) return null
  return (
    <span className="shrink-0 text-[13px] tabular-nums text-muted">
      {formatDistance(meters)}
    </span>
  )
}

export function MakerCombobox({
  shops,
  loadingMap = false,
  selectingSpotId = null,
  onPickMapShop,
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
  pickedShop = null,
}) {
  const containerRef = useRef(null)
  // Adding a new one shouldn't start from the name of the shop already picked
  const pickedName = shops.find((m) => m.id === selectedMakerId)?.name
  const newName = searchQuery === pickedName ? '' : searchQuery.trim()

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
          <Search className="w-[18px] h-[18px] text-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            placeholder={
              isAtHome
                ? 'Search brands or shops'
                : 'Search name or city'
            }
            onFocus={() => {
              // Back to a search that was left without picking anything
              if (searchQuery.trim() && !selectedMakerId) onOpenChange(true)
            }}
            onChange={(e) => onQueryChange(e.target.value)}
            className={`field pl-11 ${showClearButton ? 'pr-16' : 'pr-10'}`}
          />
          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {showClearButton && searchQuery && onClear && (
              <button
                type="button"
                title="Clear search"
                onClick={onClear}
                className="p-1 text-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              tabIndex={-1}
              onClick={() => onOpenChange(!isOpen)}
              className="p-1 text-muted hover:text-ink"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>

        {isOpen && (
          <div
            className={`absolute left-0 right-0 z-30 mt-1 ${
              showRichMeta ? 'max-h-80' : 'max-h-72'
            } overflow-y-auto rounded-2xl bg-white shadow-xl ring-1 ring-black/5 divide-y divide-line text-sm`}
          >
            {!didYouMeanDismissed && didYouMeanMakers.length > 0 && (
              <div className="px-4 py-2.5 bg-amber-50 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-amber-900 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>Did you mean?</span>
                  </p>
                  {onDismissDidYouMean && (
                    <button
                      type="button"
                      onClick={onDismissDidYouMean}
                      className="shrink-0 text-[13px] font-semibold text-amber-900 underline underline-offset-2"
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
                        className="rounded-2xl bg-white px-3 py-1.5 text-left text-sm font-medium text-ink hover:bg-amber-100 transition"
                      >
                        {sug.name}
                        {loc ? ` • ${loc}` : ''}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {shops.length > 0 ? (
              shops.map((m) => {
                if (m.isMapSpot) {
                  return (
                    <MapShopRow
                      key={m.id}
                      spot={m}
                      adding={selectingSpotId === m.id}
                      disabled={selectingSpotId !== null}
                      onPick={onPickMapShop}
                    />
                  )
                }
                const isSelected = m.id === selectedMakerId
                const addrText = formatStoreAddress(m)
                const scoopCount = scoopCounts[m.id] || 0
                const details = [
                  (isAtHome || m.type === 'packaged_brand') &&
                    formatMakerTypeLabel(m.type),
                  scoopCount > 0 &&
                    `${scoopCount} ${scoopCount === 1 ? 'scoop' : 'scoops'}`,
                ]
                  .filter(Boolean)
                  .join(' · ')
                const isBranch = Boolean(m.parent_maker_id)
                const branchLabel = isBranch
                  ? [m.city, m.address].filter(Boolean).join(' • ') || 'Branch'
                  : ''

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMaker(m)}
                    className={`w-full text-left px-4 py-2.5 hover:bg-cream transition flex items-start justify-between gap-2 ${
                      isSelected ? 'bg-blush' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      {showRichMeta ? (
                        <>
                          <p className="text-[15px] font-semibold text-ink truncate">
                            {m.name}
                          </p>
                          {details && (
                            <p className="text-[13px] text-muted">{details}</p>
                          )}
                          {addrText ? (
                            <p className="text-[13px] text-muted mt-0.5">
                              {addrText}
                            </p>
                          ) : (
                            branchLabel && (
                              <p className="text-[13px] text-muted truncate mt-0.5">
                                {branchLabel}
                              </p>
                            )
                          )}
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5">
                            <p className="text-[15px] font-semibold text-ink truncate">
                              {m.name}
                            </p>
                          </div>
                          {(addrText || branchLabel) && (
                            <p className="text-[13px] text-muted">
                              {addrText || branchLabel}
                            </p>
                          )}
                        </>
                      )}
                    </div>
                    <div className="shrink-0 flex items-center gap-1.5">
                      {!isAtHome && <ShopDistance meters={m.distanceMeters} />}
                      {isSelected && <Check className="w-4 h-4 text-pink-600" />}
                    </div>
                  </button>
                )
              })
            ) : loadingMap ? null : (
              <div className="px-4 py-3 text-muted">
                {showRichMeta
                  ? `No ${isAtHome ? 'brands or shops' : 'shops'} found for "${searchQuery.trim()}".`
                  : `No ${isAtHome ? 'brands or shops' : 'shops'} found.`}
              </div>
            )}

            {/* Below the shops, so they stay put when it goes away */}
            {loadingMap && (
              <p className="px-4 py-3 flex items-center gap-2 text-muted">
                <Loader2 className="w-4 h-4 animate-spin" />{' '}
                {shops.length > 0 ? 'Looking for more...' : 'Looking for shops...'}
              </p>
            )}

            {catalogSuggestions.length > 0 && onSelectCatalogBrand && (
              <div className="px-4 py-2.5 space-y-2">
                <p className="text-[13px] text-muted">
                  {resolvingBrand ? 'Adding brand...' : 'Suggested brands'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {catalogSuggestions.map((entry) => (
                    <button
                      key={entry.name}
                      type="button"
                      disabled={resolvingBrand}
                      onClick={() => onSelectCatalogBrand(entry)}
                      className="chip"
                    >
                      + {entry.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Adding one by hand is for when the search has finished without it */}
            {onStartNewMaker && !loadingMap && (
              <button
                type="button"
                onClick={() => onStartNewMaker(newName)}
                className="w-full text-left px-4 py-3 font-semibold text-berry hover:bg-cream flex items-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {newName
                    ? `${isAtHome ? '' : 'Not here? '}Add "${newName}"`
                    : isAtHome
                      ? 'Add a new brand or shop'
                      : 'Add a new shop'}
                </span>
              </button>
            )}
          </div>
        )}
      </div>

      {homemadeHelperText && (
        <p className="notice">
          {homemadeHelperText}
        </p>
      )}

      {footerAddress && (
        <div className="px-1 flex items-center gap-1.5 text-[13px] text-muted">
          <MapPin className="w-4 h-4 shrink-0" />
          <span className="truncate">{footerAddress}</span>
        </div>
      )}

      {!isAtHome && isShop(pickedShop) && (
        <div className="px-1">
          <ReportShopLink key={pickedShop.id} shop={pickedShop} />
        </div>
      )}
    </div>
  )
}

/**
 * Under the picked shop: says when it's far away, or when another branch of the
 * chain is much closer.
 * Only a warning, since people also log scoops they had earlier somewhere else.
 */
export function BranchNotice({ maker, check, switching = false, onSwitch }) {
  const { closer, farMeters, canAsk, message, checking, checkNow, keepPicked } =
    check

  if (closer) {
    const { branch, branchMeters, pickedMeters } = closer
    const sameCity = (branch.city || '') === (maker.city || '')
    const getPlace = (shop) => (sameCity ? shop.address : shop.city) || shop.address
    const branchAddress = [branch.address, branch.city].filter(Boolean).join(', ')
    return (
      <div role="status" className="notice mt-2 space-y-2.5">
        <div className="space-y-1">
          <p className="font-semibold">Is this the right {maker.name}?</p>
          <p>
            You picked {getPlace(maker)}, {formatDistance(pickedMeters)} from
            you. There’s one {formatDistance(branchMeters)} away at{' '}
            {branchAddress}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={switching}
            onClick={() => onSwitch(closer)}
            className="chip chip-on max-w-full"
          >
            <span className="truncate">
              {switching ? 'Switching...' : `Switch to ${getPlace(branch)}`}
            </span>
          </button>
          <button type="button" onClick={keepPicked} className="chip max-w-full bg-white">
            <span className="truncate">Keep {getPlace(maker)}</span>
          </button>
        </div>
      </div>
    )
  }

  if (farMeters) {
    return (
      <div role="status" className="notice mt-2 space-y-2.5">
        <div className="space-y-1">
          <p className="font-semibold">Is this the right shop?</p>
          <p>
            {maker.name} is {formatDistance(farMeters)} from you. If you had this
            scoop earlier, you’re all set.
          </p>
        </div>
        <button type="button" onClick={keepPicked} className="chip bg-white">
          Yes, it’s right
        </button>
      </div>
    )
  }

  if (message) {
    return (
      <p role="status" className="mt-1.5 px-1 text-[13px] text-muted">
        {message}
      </p>
    )
  }

  if (!canAsk) return null
  return (
    <p className="mt-1.5 px-1 text-[13px] text-muted">
      <button
        type="button"
        disabled={checking}
        onClick={checkNow}
        className="font-semibold text-berry"
      >
        {checking ? 'Checking...' : 'Check I’m close by'}
      </button>
    </p>
  )
}

export function NewMakerForm({
  name,
  type,
  address,
  city,
  country,
  finder,
  selectingSpotId = null,
  submitting = false,
  didYouMeanMakers = [],
  didYouMeanDismissed = false,
  onDismissDidYouMean,
  onSelectDidYouMean,
  onNameChange,
  onSwitchKind,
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
  // Find it first; typing in a shop by hand is the last resort
  const isFinding = needsAddress && !customOpen
  const showLocationControls = needsAddress && customOpen

  return (
    <div className="rounded-2xl bg-cream p-3.5 space-y-2.5">
      {needsAddress && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold text-ink">
            {customOpen ? 'Add a shop yourself' : 'Search by name'}
          </span>
          {customOpen && (
            <button
              type="button"
              onClick={() => finder.openCustom(false)}
              className="text-[13px] font-medium text-muted hover:text-ink"
            >
              Back to search
            </button>
          )}
        </div>
      )}
      <div className="flex gap-1.5">
        <input
          type="text"
          placeholder={
            isFinding
              ? 'Shop name (and city)'
              : needsAddress
                ? 'Shop name'
                : "Brand name (e.g., Oatly, Ben & Jerry's)"
          }
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            // Enter would otherwise post the whole scoop
            e.preventDefault()
            if (isFinding && !searching) onSearch()
          }}
          className="field flex-1 min-w-0 bg-white"
        />
        {isFinding && (
          <button
            type="button"
            disabled={searching}
            onClick={onSearch}
            className="btn-primary shrink-0 px-4"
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
          <div className="rounded-2xl bg-amber-50 px-3.5 py-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-amber-900 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                <span>Did you mean one of these?</span>
              </p>
              {onDismissDidYouMean && (
                <button
                  type="button"
                  onClick={onDismissDidYouMean}
                  className="shrink-0 text-[13px] font-semibold text-amber-900 underline underline-offset-2"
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
                    className="rounded-2xl bg-white px-3 py-1.5 text-left text-sm font-medium text-ink hover:bg-amber-100 transition"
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
        <p className="notice">
          {message}
        </p>
      )}

      {isFinding && matches.length > 0 && (
        <div className="rounded-2xl bg-white divide-y divide-line max-h-52 overflow-y-auto">
          {matches.map((match) => (
            <button
              key={match.id}
              type="button"
              disabled={selectingSpotId === match.id}
              onClick={() => onPickMatch(match)}
              className="w-full text-left px-4 py-2.5 hover:bg-blush transition flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-ink truncate">
                  {match.name}
                </p>
                <p className="text-[13px] text-muted truncate">
                  {match.previewText}
                </p>
              </div>
              <span className="text-[13px] text-muted shrink-0 pt-0.5">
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
          className="w-full text-left text-sm text-muted"
        >
          Can’t find it?{' '}
          <span className="font-semibold text-berry">Add it yourself</span>
        </button>
      )}

      {showLocationControls && (
        <button
          type="button"
          disabled={locating}
          onClick={onFindCurrentAddress}
          className="btn-soft w-full"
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
          className="field bg-white"
        />
      )}

      {showLocationControls && (
        <div className="grid grid-cols-2 gap-2">
          <div ref={cityDropdownRef} className="relative">
            <input
              type="text"
              placeholder="City"
              value={city}
              onFocus={onCityFocus}
              onChange={(e) => onCityChange(e.target.value)}
              className="field bg-white"
            />

            {cityDropdownRef &&
              showCityDropdown &&
              (loadingCitySuggestions || citySuggestions.length > 0) && (
                <div className="absolute left-0 right-0 sm:w-64 z-30 mt-1 max-h-44 overflow-y-auto rounded-2xl bg-white shadow-lg ring-1 ring-black/5 py-1 text-sm">
                  {loadingCitySuggestions && citySuggestions.length === 0 ? (
                    <div className="px-4 py-2 text-[13px] text-muted flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin text-pink-500" />
                      <span>Finding cities...</span>
                    </div>
                  ) : (
                    citySuggestions.map((sug) => (
                      <button
                        key={sug.id}
                        type="button"
                        onClick={() => onPickCitySuggestion?.(sug)}
                        className="w-full text-left px-4 py-2 hover:bg-cream transition"
                      >
                        <p className="font-semibold text-ink truncate">
                          {sug.city}
                        </p>
                        {sug.country && (
                          <p className="text-[13px] text-muted truncate">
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
            className="field bg-white"
          />
        </div>
      )}

      {duplicates && (
        <div className="rounded-2xl bg-amber-50 px-3.5 py-3 space-y-2">
          <p className="text-sm font-semibold text-amber-900 flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span>
              {duplicates.isExact
                ? 'This shop is already in Scoop’d. Tap it to use it.'
                : 'Is it one of these? Tap it to use it.'}
            </span>
          </p>
          {duplicates.matches.map((match) => (
            <button
              key={match.id}
              type="button"
              disabled={selectingSpotId === match.id}
              onClick={() => onPickMatch(match)}
              className="w-full text-left px-3.5 py-2.5 rounded-2xl bg-white hover:bg-amber-100 transition disabled:opacity-50"
            >
              <p className="text-[15px] font-semibold text-ink truncate">
                {match.name}
              </p>
              <p className="text-[13px] text-muted truncate">
                {match.previewText}
              </p>
            </button>
          ))}
          {!duplicates.isExact && (
            <button
              type="button"
              disabled={submitting}
              onClick={onConfirmNew}
              className="w-full py-2 text-sm font-semibold text-amber-900 disabled:opacity-50"
            >
              {submitting ? 'Checking & Saving...' : 'No, mine is a different shop'}
            </button>
          )}
        </div>
      )}

      {showLocationControls && addressUnknown && !duplicates && (
        <div className="rounded-2xl bg-amber-50 px-3.5 py-3 space-y-2">
          <p className="text-sm font-semibold text-amber-900">
            We can’t find that address on the map. Check the spelling, or tap
            Find Location if you’re there now.
          </p>
          <button
            type="button"
            disabled={submitting || locating}
            onClick={onConfirmAddress}
            className="w-full py-2 text-sm font-semibold text-amber-900 disabled:opacity-50"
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
          className="btn-primary w-full"
        >
          {submitting
            ? 'Checking & Saving...'
            : needsAddress
              ? 'Save shop'
              : 'Save brand'}
        </button>
      )}

      <p className="text-[13px] text-muted">
        {needsAddress ? 'Is it a store-bought pint?' : 'Is it from an ice cream shop?'}{' '}
        <button
          type="button"
          onClick={onSwitchKind}
          className="font-semibold text-berry"
        >
          {needsAddress ? 'Add the brand instead' : 'Add the shop instead'}
        </button>
      </p>
    </div>
  )
}

/** A button that opens the camera (`useCamera`) or the device's own way to pick a photo. */
function PhotoButton({ icon: Icon, label, useCamera = false, onSelectFile }) {
  return (
    <label className="chip h-11 min-w-0 cursor-pointer px-3.5 text-[15px]">
      <Icon className="w-5 h-5 shrink-0 text-pink-600" />
      <span className="truncate max-w-[110px]">{label}</span>
      <input
        type="file"
        accept="image/*"
        capture={useCamera ? 'environment' : undefined}
        className="hidden"
        // Lets the same photo be picked again, and closing the camera keeps the photo you had
        onClick={(e) => {
          e.currentTarget.value = ''
        }}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onSelectFile(file)
        }}
      />
    </label>
  )
}

/** Saves a photo just taken in Scoop'd to the phone, which browsers never do by themselves. */
function SavePhotoButton({ file }) {
  const [result, setResult] = useState('')
  const way = getSavePhotoWay(file)
  if (!way) return null

  return (
    <>
      <button
        type="button"
        onClick={async () => setResult(await savePhotoToPhone(file))}
        className="btn-soft px-4"
      >
        {result === 'done' ? <Check className="w-5 h-5" /> : <Download className="w-5 h-5" />}
        Save to my phone
      </button>
      <span role="status" className="order-last w-full text-[13px] text-muted empty:hidden">
        {result === 'failed'
          ? "That didn't work. Please try again."
          : way === 'share'
            ? 'Then tap Save Image'
            : result === 'done'
              ? 'Look in your Downloads'
              : ''}
      </span>
    </>
  )
}

export function PhotoUploadRow({
  photoFile,
  photoUrl = null,
  onSelectFile,
  onRemovePhoto = null,
  rightMeta = null,
}) {
  const [takenFile, setTakenFile] = useState(null)
  // Computers ignore the request for a camera, so they get one button
  const hasCameraButton = isPhoneOrTablet()
  const isTaken = Boolean(photoFile) && (photoFile === takenFile || isFromIPhoneCamera(photoFile))

  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
        {hasCameraButton && (
          <PhotoButton
            icon={Camera}
            label={isTaken ? 'Retake photo' : 'Take photo'}
            useCamera
            onSelectFile={(file) => {
              setTakenFile(file)
              onSelectFile(file)
            }}
          />
        )}
        <PhotoButton
          icon={hasCameraButton ? Images : Camera}
          label={
            photoFile && !isTaken
              ? photoFile.name
              : hasCameraButton
                ? 'Choose photo'
                : photoUrl
                  ? 'Replace photo'
                  : 'Add photo'
          }
          onSelectFile={onSelectFile}
        />
      </div>

      {isTaken && <SavePhotoButton key={photoFile.lastModified} file={photoFile} />}

      {onRemovePhoto && (photoUrl || photoFile) ? (
        <button
          type="button"
          onClick={onRemovePhoto}
          aria-label="Remove photo"
          className="ml-auto h-11 px-2 text-sm font-medium text-red-600 hover:text-red-700 flex items-center gap-1"
        >
          <Trash2 className="w-3.5 h-3.5" /> Remove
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
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span
          className={
            compact
              ? 'min-w-0 truncate text-sm text-muted'
              : 'field-label'
          }
        >
          {label}
        </span>
        <span
          className={
            compact
              ? 'flex shrink-0 items-center gap-1.5 text-base font-bold tabular-nums text-ink'
              : 'flex shrink-0 items-center gap-2 text-xl font-bold tabular-nums text-ink'
          }
        >
          <RatingScoop rating={safeValue} className={compact ? 'w-4 h-4' : 'w-6 h-6'} />
          {safeValue.toFixed(1)}
        </span>
      </div>
      <input
        type="range"
        aria-label={label}
        min={MIN_CHECK_IN_RATING}
        max={MAX_CHECK_IN_RATING}
        step={RATING_STEP}
        value={safeValue}
        onChange={(e) => onChange(sanitizeRating(e.target.value, safeValue))}
        style={{
          background: `linear-gradient(to right, var(--color-pink-600) ${percent}%, var(--color-line) ${percent}%)`,
        }}
        className="rating-slider"
      />
      <div className="flex items-center justify-between text-xs tabular-nums text-muted px-0.5">
        <span>0.0</span>
        <span>2.5</span>
        <span>5.0</span>
      </div>
    </div>
  )
}

export function TastingNotesPicker({
  flavorNames,
  selectedNotes,
  onToggleNote,
  onChangeSelectedNotes,
  typedNote,
  onTypedNoteChange,
}) {
  const [showAllNotes, setShowAllNotes] = useState(false)

  const namedFlavors = flavorNames.map((name) => name.trim()).filter(Boolean)
  const flavorNotes = suggestTastingNotes(namedFlavors)
  const hasFlavorNotes = flavorNotes.length > 0

  // Creamy is the most picked note, so it stays in reach next to the flavor's own
  const suggestedNotes = hasFlavorNotes
    ? dedupeNotes([...flavorNotes, 'Creamy'])
    : TOP_TASTING_NOTES

  // Picked notes come last so they replace a suggestion that differs only in
  // capitals, and stay on screen when the flavor name changes
  const dairyFreeKey = getNoteKey(DAIRY_FREE_NOTE)
  const pickedDairyFree = selectedNotes.find((note) => getNoteKey(note) === dairyFreeKey)
  const visibleNotes = dedupeNotes([
    ...suggestedNotes,
    ...(showAllNotes ? DEFAULT_TASTING_NOTES : []),
    ...selectedNotes,
  ]).filter((note) => getNoteKey(note) !== dairyFreeKey)

  function addNote() {
    onChangeSelectedNotes(addTypedNote(selectedNotes, typedNote, namedFlavors))
    onTypedNoteChange('')
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="field-label">
          Tasting notes{' '}
          <span className="text-muted font-normal">(optional)</span>
        </label>
        <button
          type="button"
          onClick={() => setShowAllNotes((prev) => !prev)}
          className="btn-text"
        >
          {showAllNotes ? 'Fewer notes' : '+ More notes'}
        </button>
      </div>

      <button
        type="button"
        aria-pressed={Boolean(pickedDairyFree)}
        onClick={() => onToggleNote(pickedDairyFree || DAIRY_FREE_NOTE)}
        className={`chip ${pickedDairyFree ? 'chip-on' : ''}`}
      >
        <MilkOff className="w-4 h-4" /> {DAIRY_FREE_NOTE}
      </button>

      {hasFlavorNotes && (
        <p className="text-[13px] text-muted">
          Ideas for {namedFlavors.length > 1 ? 'your flavors' : namedFlavors[0]}
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {visibleNotes.map((note) => {
          const active = selectedNotes.includes(note)
          return (
            <button
              key={note}
              type="button"
              aria-pressed={active}
              onClick={() => onToggleNote(note)}
              className={`chip ${
                active ? 'chip-on' : ''
              }`}
            >
              {note}
            </button>
          )
        })}
      </div>

      <div className="relative">
        <input
          type="text"
          placeholder="Add your own"
          aria-label="Add your own tasting note"
          value={typedNote}
          onChange={(e) => onTypedNoteChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            // Enter would otherwise post the whole scoop
            e.preventDefault()
            addNote()
          }}
          className="field pr-20"
        />
        <button
          type="button"
          aria-label="Add tasting note"
          disabled={!typedNote.trim()}
          // Keeps the phone's keyboard up, to type another note
          onMouseDown={(e) => e.preventDefault()}
          onClick={addNote}
          className="btn-soft absolute right-1 top-1 h-9 px-4 text-sm"
        >
          Add
        </button>
      </div>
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
      <label className="field-label">
        Tag friends <span className="text-muted font-normal">(optional)</span>
      </label>

      {selectedUsers.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedUsers.map((u) => {
            const label = getUserDisplayName(u)
            return (
              <span
                key={u.id}
                className="chip bg-pink-100 text-pink-800"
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
                  <X className="w-4 h-4" />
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
          placeholder="Search people who follow you back"
          className="field"
        />

        {open && (
          <div className="absolute left-0 right-0 z-30 mt-1 max-h-44 overflow-y-auto rounded-2xl bg-white shadow-lg ring-1 ring-black/5 divide-y divide-line text-[15px]">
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
                  className="w-full text-left px-4 py-2.5 hover:bg-cream font-medium text-ink flex items-center justify-between gap-2"
                >
                  <span className="truncate">{getUserDisplayName(u)}</span>
                  {u.username && (
                    <span className="text-[13px] text-muted shrink-0">
                      @{u.username}
                    </span>
                  )}
                </button>
              ))
            ) : (
              <div className="px-4 py-2.5 text-sm text-muted">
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