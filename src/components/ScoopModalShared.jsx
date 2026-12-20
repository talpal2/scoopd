import { useEffect, useMemo, useRef, useState } from 'react'
import { Home, UserPlus, X } from 'lucide-react'
import { VESSELS, DEFAULT_TASTING_NOTES } from '../constants/iceCreamOptions'

export const SCOOPD_AT_HOME_LABEL = "Scoop'd at Home!"
export const HOMEMADE_MAKER_NAME = 'Homemade'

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

export function isCheckInAtHome(checkInOrMaker) {
  if (!checkInOrMaker) return false
  if (typeof checkInOrMaker.is_at_home === 'boolean') {
    return checkInOrMaker.is_at_home
  }
  const label = String(checkInOrMaker.location_label || '').trim().toLowerCase()
  return label === SCOOPD_AT_HOME_LABEL.toLowerCase()
}

export function sanitizeRating(value, fallback = 4.0) {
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
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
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
  return 'Parlor & Brand'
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

export function AtHomeHeaderSwitch({ isAtHome, onToggle }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isAtHome}
      onClick={onToggle}
      title={
        isAtHome
          ? `${SCOOPD_AT_HOME_LABEL} (no location pin)`
          : 'Switch to At Home (skip location pins)'
      }
      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition flex items-center gap-1 shrink-0 ${
        isAtHome
          ? 'bg-amber-500 text-white border-amber-500'
          : 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
      }`}
    >
      <Home className="w-3 h-3 shrink-0" />
      <span>{isAtHome ? 'At Home' : 'Parlor / Store'}</span>
    </button>
  )
}

export function RatingSlider({
  label,
  value,
  onChange,
  compact = false,
}) {
  const safeValue = sanitizeRating(value, 4.0)
  const percent = ((safeValue - MIN_CHECK_IN_RATING) / (MAX_CHECK_IN_RATING - MIN_CHECK_IN_RATING)) * 100

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className={compact ? 'text-[11px] font-semibold text-gray-600' : 'text-xs font-semibold text-gray-700'}>
          {label}
        </span>
        <span className={compact ? 'text-xs font-extrabold text-pink-600' : 'text-sm font-extrabold text-pink-600'}>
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
    const selectedSet = new Set(selectedNotes)
    const topSet = new Set(TOP_TASTING_NOTES.map((n) => n.toLowerCase()))

    const orderedTop = TOP_TASTING_NOTES.filter((note) =>
      showAllNotes ? true : true
    )

    if (showAllNotes) {
      const extras = [...DEFAULT_TASTING_NOTES, ...selectedNotes].filter(
        (note) => !topSet.has(String(note).toLowerCase())
      )
      return Array.from(new Set([...orderedTop, ...extras]))
    }

    const pinnedExtras = selectedNotes.filter(
      (note) => !topSet.has(String(note).toLowerCase())
    )
    return Array.from(new Set([...orderedTop, ...pinnedExtras]))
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
          Tasting Notes <span className="text-gray-400 font-normal">(optional)</span>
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
                    onChangeSelectedUsers(selectedUsers.filter((item) => item.id !== u.id))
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