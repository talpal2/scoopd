import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { compressScoopImage } from '../lib/imageUtils'
import EditCheckInModal from './EditCheckInModal'
import {
  Camera,
  Check,
  ChevronDown,
  Pencil,
  Search,
  SlidersHorizontal,
  Trash2,
  Users,
  X,
} from 'lucide-react'

const RATING_BUCKETS = Array.from({ length: 11 }, (_, idx) => (idx * 0.5).toFixed(1))

const SCOOP_COLORS = [
  'bg-slate-200 text-slate-700 border-slate-300',
  'bg-stone-200 text-stone-700 border-stone-300',
  'bg-amber-100 text-amber-800 border-amber-200',
  'bg-amber-200 text-amber-900 border-amber-300',
  'bg-orange-100 text-orange-900 border-orange-200',
  'bg-orange-200 text-orange-950 border-orange-300',
  'bg-rose-100 text-rose-800 border-rose-200',
  'bg-rose-200 text-rose-900 border-rose-300',
  'bg-pink-200 text-pink-900 border-pink-300',
  'bg-pink-300 text-pink-950 border-pink-400',
  'bg-pink-500 text-white border-pink-600',
]

function getTopValue(items, keyFn) {
  const counts = {}
  for (const item of items) {
    const val = keyFn(item)
    if (!val) continue
    counts[val] = (counts[val] || 0) + 1
  }
  const entries = Object.entries(counts)
  if (entries.length === 0) return null
  entries.sort((a, b) => b[1] - a[1])
  return { label: entries[0][0], count: entries[0][1] }
}

function SearchableFilterSelect({ label, allLabel, options, value, onChange }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const containerRef = useRef(null)

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const filteredOptions = options.filter((opt) =>
    opt.toLowerCase().includes(query.trim().toLowerCase())
  )

  const displayValue = value === 'all' ? '' : value

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-[10px] font-bold uppercase tracking-wide text-gray-500 mb-1">
        {label}
      </label>
      <div className="relative">
        <input
          type="text"
          value={open ? query : displayValue}
          placeholder={allLabel}
          onFocus={() => {
            setOpen(true)
            setQuery('')
          }}
          onChange={(e) => {
            setQuery(e.target.value)
            if (!open) setOpen(true)
          }}
          className={`w-full pl-2.5 pr-12 py-1.5 rounded-lg border bg-white text-xs focus:outline-none focus:ring-2 focus:ring-pink-400 ${
            value !== 'all'
              ? 'border-pink-300 font-semibold text-gray-900'
              : 'border-gray-200 text-gray-700'
          }`}
        />
        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {value !== 'all' && (
            <button
              type="button"
              title="Clear filter"
              onClick={() => {
                onChange('all')
                setQuery('')
                setOpen(false)
              }}
              className="p-0.5 text-gray-400 hover:text-gray-600"
            >
              <X className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              setOpen((prev) => !prev)
              setQuery('')
            }}
            className="p-0.5 text-gray-400 hover:text-gray-600"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {open && (
        <ul className="absolute z-20 mt-1 w-full max-h-44 overflow-y-auto rounded-xl border border-pink-100 bg-white shadow-lg py-1 text-xs">
          <li>
            <button
              type="button"
              onClick={() => {
                onChange('all')
                setQuery('')
                setOpen(false)
              }}
              className={`w-full text-left px-3 py-1.5 hover:bg-pink-50 flex items-center justify-between ${
                value === 'all' ? 'font-bold text-pink-600 bg-pink-50/60' : 'text-gray-600'
              }`}
            >
              <span>{allLabel}</span>
              {value === 'all' && <Check className="w-3 h-3" />}
            </button>
          </li>

          {filteredOptions.length === 0 ? (
            <li className="px-3 py-2 text-[11px] text-gray-400">No matches</li>
          ) : (
            filteredOptions.map((opt) => (
              <li key={opt}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(opt)
                    setQuery('')
                    setOpen(false)
                  }}
                  className={`w-full text-left px-3 py-1.5 hover:bg-pink-50 flex items-center justify-between ${
                    value === opt ? 'font-bold text-pink-600 bg-pink-50/60' : 'text-gray-800'
                  }`}
                >
                  <span className="truncate">{opt}</span>
                  {value === opt && <Check className="w-3 h-3 shrink-0" />}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}

export default function ProfileView({
  userId,
  profile,
  checkIns,
  followingIds,
  onProfileUpdated,
  onOpenFriends,
  onRefreshFeed,
}) {
  const [profileTab, setProfileTab] = useState('overview')
  const [sortBy, setSortBy] = useState('recent')
  const [searchQuery, setSearchQuery] = useState('')
  const [minRating, setMinRating] = useState('all')
  const [makerFilter, setMakerFilter] = useState('all')
  const [vesselFilter, setVesselFilter] = useState('all')
  const [styleFilter, setStyleFilter] = useState('all')
  const [noteFilter, setNoteFilter] = useState('all')
  const [onlyWithPhotos, setOnlyWithPhotos] = useState(false)
  const [showFilters, setShowFilters] = useState(true)

  const [myCheckIns, setMyCheckIns] = useState([])
  const [loadingScoops, setLoadingScoops] = useState(false)
  const [editingScoop, setEditingScoop] = useState(null)
  const [deletingId, setDeletingId] = useState(null)

  const [displayName, setDisplayName] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [avatarFile, setAvatarFile] = useState(null)
  const [saving, setSaving] = useState(false)
  const [savedBanner, setSavedBanner] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name || '')
      setAvatarUrl(profile.avatar_url || '')
    }
  }, [profile])

  async function loadAllMyCheckIns() {
    if (!userId) return
    setLoadingScoops(true)
    const { data, error } = await supabase
      .from('check_ins')
      .select(`
        *,
        flavors (
          name,
          base_style,
          makers (name, type, city, country)
        )
      `)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })

    if (!error && data) {
      setMyCheckIns(data)
    }
    setLoadingScoops(false)
  }

  useEffect(() => {
    loadAllMyCheckIns()
  }, [userId, checkIns])

  async function handleDeleteScoop(scoopId, flavorName) {
    const confirmed = window.confirm(
      `Delete your scoop of "${flavorName || 'this flavor'}"? This cannot be undone.`
    )
    if (!confirmed) return

    setDeletingId(scoopId)
    const { error } = await supabase
      .from('check_ins')
      .delete()
      .eq('id', scoopId)
      .eq('user_id', userId)

    setDeletingId(null)

    if (error) {
      alert(`Could not delete scoop: ${error.message}`)
      return
    }

    setMyCheckIns((prev) => prev.filter((item) => item.id !== scoopId))
    if (onRefreshFeed) {
      onRefreshFeed()
    }
  }

  const availableMakers = Array.from(
    new Set(myCheckIns.map((c) => c.flavors?.makers?.name).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b))

  const availableVessels = Array.from(
    new Set(myCheckIns.map((c) => c.vessel).filter(Boolean))
  ).sort()

  const availableStyles = Array.from(
    new Set(myCheckIns.map((c) => c.flavors?.base_style).filter(Boolean))
  ).sort()

  const availableNotes = Array.from(
    new Set(
      myCheckIns.flatMap((c) =>
        Array.isArray(c.tasting_notes) ? c.tasting_notes : []
      )
    )
  ).sort()

  const activeFilterCount = [
    searchQuery.trim() !== '',
    minRating !== 'all',
    makerFilter !== 'all',
    vesselFilter !== 'all',
    styleFilter !== 'all',
    noteFilter !== 'all',
    onlyWithPhotos,
  ].filter(Boolean).length

  function resetFilters() {
    setSearchQuery('')
    setMinRating('all')
    setMakerFilter('all')
    setVesselFilter('all')
    setStyleFilter('all')
    setNoteFilter('all')
    setOnlyWithPhotos(false)
  }

  const filteredMyCheckIns = myCheckIns.filter((item) => {
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase()
      const haystack = [
        item.flavors?.name,
        item.flavors?.makers?.name,
        item.flavors?.makers?.city,
        item.flavors?.makers?.country,
        item.comment,
        ...(Array.isArray(item.tasting_notes) ? item.tasting_notes : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(q)) return false
    }

    if (minRating !== 'all' && Number(item.rating) < Number(minRating)) {
      return false
    }

    if (makerFilter !== 'all' && item.flavors?.makers?.name !== makerFilter) {
      return false
    }

    if (vesselFilter !== 'all' && item.vessel !== vesselFilter) {
      return false
    }

    if (styleFilter !== 'all' && item.flavors?.base_style !== styleFilter) {
      return false
    }

    if (
      noteFilter !== 'all' &&
      (!Array.isArray(item.tasting_notes) || !item.tasting_notes.includes(noteFilter))
    ) {
      return false
    }

    if (onlyWithPhotos && !item.photo_url) {
      return false
    }

    return true
  })

  const sortedMyCheckIns = [...filteredMyCheckIns].sort((a, b) => {
    if (sortBy === 'highest') {
      return Number(b.rating) - Number(a.rating)
    }
    if (sortBy === 'lowest') {
      return Number(a.rating) - Number(b.rating)
    }
    return new Date(b.created_at) - new Date(a.created_at)
  })

  const avgRating =
    myCheckIns.length > 0
      ? (
          myCheckIns.reduce((sum, item) => sum + Number(item.rating), 0) / myCheckIns.length
        ).toFixed(2)
      : '—'

  const topVessel = getTopValue(myCheckIns, (c) => c.vessel)
  const favoriteConeType = getTopValue(
    myCheckIns.filter((c) => (c.vessel || '').toLowerCase().includes('cone')),
    (c) => c.vessel
  )
  const topStyle = getTopValue(myCheckIns, (c) => c.flavors?.base_style)

  const countries = new Set(
    myCheckIns
      .map((c) => (c.flavors?.makers?.country || '').trim())
      .filter(Boolean)
  )

  const ratingCounts = Object.fromEntries(RATING_BUCKETS.map((b) => [b, 0]))
  for (const item of myCheckIns) {
    const key = Number(item.rating).toFixed(1)
    if (Object.prototype.hasOwnProperty.call(ratingCounts, key)) {
      ratingCounts[key] += 1
    }
  }
  const maxBucketCount = Math.max(1, ...Object.values(ratingCounts))
  const towerScoops = [...RATING_BUCKETS].reverse()

  async function handleSaveProfile(e) {
    e.preventDefault()
    setErrorMsg('')
    setSavedBanner(false)
    setSaving(true)

    try {
      let nextAvatarUrl = avatarUrl || null

      if (avatarFile) {
        const compressed = await compressScoopImage(avatarFile, 512, 0.8)
        const filePath = `avatars/${userId}-${Date.now()}.jpg`
        const { error: uploadError } = await supabase.storage
          .from('scoop-photos')
          .upload(filePath, compressed)
        if (uploadError) throw uploadError

        const { data: urlData } = supabase.storage
          .from('scoop-photos')
          .getPublicUrl(filePath)
        nextAvatarUrl = urlData.publicUrl
      }

      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          display_name: displayName.trim() || null,
          avatar_url: nextAvatarUrl,
        })
        .eq('id', userId)

      if (updateError) throw updateError

      setAvatarUrl(nextAvatarUrl || '')
      setAvatarFile(null)
      setSavedBanner(true)
      onProfileUpdated()
    } catch (err) {
      setErrorMsg(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Profile Sub-Navigation Tabs */}
      <div className="grid grid-cols-2 gap-1.5 bg-pink-100/70 p-1 rounded-2xl border border-pink-100">
        <button
          type="button"
          onClick={() => setProfileTab('overview')}
          className={`py-2 rounded-xl text-xs font-extrabold transition ${
            profileTab === 'overview'
              ? 'bg-white text-pink-600 shadow-2xs'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          Overview
        </button>
        <button
          type="button"
          onClick={() => setProfileTab('history')}
          className={`py-2 rounded-xl text-xs font-extrabold transition ${
            profileTab === 'history'
              ? 'bg-white text-pink-600 shadow-2xs'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          My Past Scoops ({myCheckIns.length})
        </button>
      </div>

      {profileTab === 'overview' ? (
        <>
          {/* Profile Header & Optional Details Form */}
          <section className="bg-white rounded-2xl border border-pink-100 p-5 shadow-xs space-y-4">
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={displayName || profile?.username || 'Profile'}
                    className="w-16 h-16 rounded-2xl object-cover border border-pink-200"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl bg-pink-100 text-pink-600 font-extrabold text-xl flex items-center justify-center">
                    {(displayName || profile?.username || 'S')[0].toUpperCase()}
                  </div>
                )}
                <label
                  title="Upload profile photo"
                  className="absolute -bottom-1.5 -right-1.5 p-1.5 rounded-full bg-pink-500 text-white shadow-xs cursor-pointer hover:bg-pink-600"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) {
                        setAvatarFile(f)
                        setAvatarUrl(URL.createObjectURL(f))
                      }
                    }}
                  />
                </label>
              </div>

              <div>
                <h2 className="text-lg font-extrabold text-gray-900">
                  {displayName || profile?.display_name || `@${profile?.username}`}
                </h2>
                <p className="text-xs text-gray-500">@{profile?.username}</p>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {errorMsg}
              </div>
            )}

            {savedBanner && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
                <Check className="w-4 h-4" /> Profile updated!
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Real Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Your real name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white font-bold text-xs shadow-xs transition disabled:opacity-50"
              >
                {saving ? 'Saving Profile...' : 'Save Profile'}
              </button>
            </form>
          </section>

          {/* Scoop Stats Grid */}
          <section className="grid grid-cols-2 gap-2.5">
            <div className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-gray-500">Avg Scoop&apos;d Rating</p>
              <p className="text-xl font-extrabold text-pink-600 mt-1">
                {avgRating === '—' ? '—' : `${avgRating} / 5.0 🍦`}
              </p>
            </div>

            <button
              type="button"
              onClick={onOpenFriends}
              className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs text-left hover:bg-pink-50/40 transition"
            >
              <p className="text-[11px] font-semibold text-gray-500 flex items-center justify-between">
                <span>Your Friends</span>
                <Users className="w-3.5 h-3.5 text-pink-500" />
              </p>
              <p className="text-xl font-extrabold text-gray-900 mt-1">{followingIds.length}</p>
            </button>

            <div className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-gray-500">Most Common Vessel</p>
              <p className="text-sm font-extrabold text-gray-900 mt-1.5">
                {topVessel ? `${topVessel.label} (${topVessel.count})` : '—'}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-gray-500">Favorite Cone Type</p>
              <p className="text-sm font-extrabold text-gray-900 mt-1.5">
                {favoriteConeType ? `${favoriteConeType.label} (${favoriteConeType.count})` : '—'}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-gray-500">Go-To Style</p>
              <p className="text-sm font-extrabold text-gray-900 mt-1.5">
                {topStyle ? topStyle.label : '—'}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-gray-500">Total Scoops &amp; Countries</p>
              <p className="text-sm font-extrabold text-gray-900 mt-1.5">
                {myCheckIns.length} scoops • {countries.size}{' '}
                {countries.size === 1 ? 'country' : 'countries'}
              </p>
            </div>
          </section>

          {/* Your Scoop'd Stack */}
          <section className="bg-white rounded-2xl border border-pink-100 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-gray-900">Your Scoop&apos;d Stack</h3>
                <p className="text-[11px] text-gray-500">5.0 at the crown down to 0.0 on the cone</p>
              </div>
              <span className="text-xs font-bold text-pink-600">{myCheckIns.length} scoops</span>
            </div>

            {loadingScoops && myCheckIns.length === 0 ? (
              <p className="text-xs text-gray-400">Loading your scoops...</p>
            ) : myCheckIns.length === 0 ? (
              <p className="text-xs text-gray-400">
                Log a scoop to start stacking your cone tower.
              </p>
            ) : (
              <div className="flex flex-col items-center pt-1">
                <div className="w-full max-w-xs flex flex-col items-center -space-y-1.5">
                  {towerScoops.map((bucket) => {
                    const bucketIdx = RATING_BUCKETS.indexOf(bucket)
                    const count = ratingCounts[bucket] || 0
                    const ratio = count / maxBucketCount
                    const widthPct = count > 0 ? Math.round(52 + ratio * 44) : 44
                    const colorClass = SCOOP_COLORS[bucketIdx] || SCOOP_COLORS[5]

                    return (
                      <div
                        key={bucket}
                        style={{ width: `${widthPct}%` }}
                        className={`h-8 rounded-full border px-3 flex items-center justify-between text-xs font-bold transition-all ${colorClass} ${
                          count === 0 ? 'opacity-45' : 'shadow-2xs'
                        }`}
                      >
                        <span className="tabular-nums">{bucket}</span>
                        <span className="tabular-nums">
                          {count} {count === 1 ? 'scoop' : 'scoops'}
                        </span>
                      </div>
                    )
                  })}
                </div>

                {/* Waffle Cone Base */}
                <div
                  className="w-0 h-0 mt-1 border-l-[68px] border-l-transparent border-r-[68px] border-r-transparent border-t-[92px] border-t-amber-500 drop-shadow-xs"
                  aria-hidden="true"
                />
              </div>
            )}
          </section>
        </>
      ) : (
        /* Dedicated My Past Scoops Tab with Filtering + Edit/Delete */
        <section className="bg-white rounded-2xl border border-pink-100 p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-gray-900">My Past Scoops</h3>
              <p className="text-[11px] text-gray-500">
                Showing {sortedMyCheckIns.length} of {myCheckIns.length} scoops
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowFilters(!showFilters)}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1 transition ${
                  showFilters || activeFilterCount > 0
                    ? 'bg-pink-50 border-pink-200 text-pink-700'
                    : 'bg-gray-50 border-gray-200 text-gray-600'
                }`}
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-pink-500 text-white text-[10px]">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Search + Sort Row */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search your Scoops!"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-7 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-pink-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl text-[11px] font-semibold shrink-0">
              <button
                type="button"
                onClick={() => setSortBy('recent')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  sortBy === 'recent' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500'
                }`}
              >
                Recent
              </button>
              <button
                type="button"
                onClick={() => setSortBy('highest')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  sortBy === 'highest' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500'
                }`}
              >
                Top Rated
              </button>
              <button
                type="button"
                onClick={() => setSortBy('lowest')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  sortBy === 'lowest' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500'
                }`}
              >
                Lowest
              </button>
            </div>
          </div>

          {/* Collapsible Multi-Filter Drawer */}
          {showFilters && (
            <div className="p-3 rounded-xl bg-pink-50/40 border border-pink-100 space-y-2.5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500 mb-1">
                  Minimum Rating
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'All', val: 'all' },
                    { label: '3.0+', val: '3.0' },
                    { label: '4.0+', val: '4.0' },
                    { label: '4.5+', val: '4.5' },
                    { label: '5.0 Only', val: '5.0' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setMinRating(opt.val)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                        minRating === opt.val
                          ? 'bg-pink-500 text-white border-pink-500'
                          : 'bg-white text-gray-600 border-gray-200 hover:bg-pink-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <SearchableFilterSelect
                  label="Maker / Parlor"
                  allLabel="All Makers & Parlors"
                  options={availableMakers}
                  value={makerFilter}
                  onChange={setMakerFilter}
                />

                <SearchableFilterSelect
                  label="Vessel"
                  allLabel="All Vessels"
                  options={availableVessels}
                  value={vesselFilter}
                  onChange={setVesselFilter}
                />

                <SearchableFilterSelect
                  label="Base Style"
                  allLabel="All Styles"
                  options={availableStyles}
                  value={styleFilter}
                  onChange={setStyleFilter}
                />

                <SearchableFilterSelect
                  label="Tasting Note"
                  allLabel="All Notes"
                  options={availableNotes}
                  value={noteFilter}
                  onChange={setNoteFilter}
                />
              </div>

              <div className="flex items-center justify-between pt-0.5">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyWithPhotos}
                    onChange={(e) => setOnlyWithPhotos(e.target.checked)}
                    className="rounded border-gray-300 text-pink-500 focus:ring-pink-400"
                  />
                  <span>Only scoops with photos</span>
                </label>

                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-[11px] font-bold text-pink-600 hover:text-pink-700 underline"
                  >
                    Reset all filters
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Filtered Results List */}
          {loadingScoops && myCheckIns.length === 0 ? (
            <p className="text-xs text-gray-400 py-4 text-center">
              Loading your past scoops...
            </p>
          ) : myCheckIns.length === 0 ? (
            <p className="text-xs text-gray-400 py-4 text-center">
              You haven&apos;t logged any scoops yet.
            </p>
          ) : sortedMyCheckIns.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-xs text-gray-500">No scoops match your current filters.</p>
              <button
                type="button"
                onClick={resetFilters}
                className="px-3 py-1.5 rounded-xl bg-pink-500 text-white text-xs font-bold hover:bg-pink-600"
              >
                Clear Filters
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {sortedMyCheckIns.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-pink-100/80 bg-pink-50/20 p-3 flex items-start gap-3"
                >
                  {item.photo_url ? (
                    <img
                      src={item.photo_url}
                      alt={item.flavors?.name || 'Scoop photo'}
                      className="w-14 h-14 rounded-lg object-cover shrink-0 border border-pink-100"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-lg bg-pink-100/70 text-pink-500 flex items-center justify-center text-lg shrink-0">
                      🍦
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-gray-900 truncate">
                          {item.flavors?.name}
                        </p>
                        <p className="text-[11px] font-medium text-pink-600 truncate">
                          {item.flavors?.makers?.name}
                          {item.flavors?.makers?.city ? ` • ${item.flavors.makers.city}` : ''}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-lg bg-pink-100 text-pink-700 font-extrabold text-[11px] shrink-0">
                        {Number(item.rating).toFixed(1)} / 5.0
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-gray-500">
                      {item.flavors?.base_style && (
                        <span className="px-1.5 py-0.5 rounded bg-pink-50 border border-pink-200 text-pink-700 font-medium">
                          {item.flavors.base_style}
                        </span>
                      )}
                      {item.vessel && (
                        <span className="px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
                          {item.vessel}
                        </span>
                      )}
                      {item.created_at && (
                        <span>
                          {new Date(item.created_at).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      )}
                    </div>

                    {item.comment && (
                      <p className="text-xs text-gray-700">{item.comment}</p>
                    )}

                    {Array.isArray(item.tasting_notes) && item.tasting_notes.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {item.tasting_notes.map((tag) => (
                          <span
                            key={tag}
                            className="px-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-medium text-amber-900"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Edit & Delete Actions */}
                    <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-pink-100/70">
                      <button
                        type="button"
                        onClick={() => setEditingScoop(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-[11px] font-bold text-gray-700 hover:bg-pink-50 hover:border-pink-200 hover:text-pink-700 transition"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={deletingId === item.id}
                        onClick={() => handleDeleteScoop(item.id, item.flavors?.name)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-[11px] font-bold text-red-600 hover:bg-red-50 hover:border-red-200 transition disabled:opacity-50"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{deletingId === item.id ? 'Deleting...' : 'Delete'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {editingScoop && (
        <EditCheckInModal
          checkIn={editingScoop}
          onClose={() => setEditingScoop(null)}
          onSaved={() => {
            setEditingScoop(null)
            loadAllMyCheckIns()
            if (onRefreshFeed) {
              onRefreshFeed()
            }
          }}
        />
      )}
    </div>
  )
}
