import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { supabase } from '../lib/supabase'
import { compressScoopImage } from '../lib/imageUtils'
import { getCheckInFlavorEntries } from '../lib/flavorBreakdown'
import { geocodeLocationQuery } from '../lib/parlorSearch'
import { evaluateBadges, getBadgeUnlockKey } from '../lib/badges'
import { formatStoreAddress, isCheckInAtHome } from './LogScoopModal'
import BadgesSection from './BadgesSection'
import EditCheckInModal from './EditCheckInModal'
import FollowingListModal from './FollowingListModal'
import ScoopReactionsModal from './ScoopReactionsModal'
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  Globe,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Pencil,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserPlus,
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

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function formatCheckInRating(value) {
  const num = Number(value ?? 0)
  if (!Number.isFinite(num)) return '0.0'
  const roundedTwo = Math.round(num * 100) / 100
  return Math.abs(roundedTwo * 10 - Math.round(roundedTwo * 10)) < 0.001
    ? roundedTwo.toFixed(1)
    : roundedTwo.toFixed(2)
}

function hasValidCoords(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  )
}

function getScoopCoords(item) {
  if (isCheckInAtHome(item)) return null

  const lat = hasValidCoords(item.checkin_lat, item.checkin_lng)
    ? item.checkin_lat
    : hasValidCoords(item.flavors?.makers?.lat, item.flavors?.makers?.lng)
      ? item.flavors.makers.lat
      : null
  const lng = hasValidCoords(item.checkin_lat, item.checkin_lng)
    ? item.checkin_lng
    : hasValidCoords(item.flavors?.makers?.lat, item.flavors?.makers?.lng)
      ? item.flavors.makers.lng
      : null

  if (!hasValidCoords(lat, lng)) return null
  return { lat, lng }
}

function getTopScoopCountry(scoops) {
  const counts = new Map()

  for (const item of Array.isArray(scoops) ? scoops : []) {
    if (isCheckInAtHome(item)) continue
    const rawCountry = String(item?.flavors?.makers?.country || '').trim()
    if (!rawCountry) continue

    const key = rawCountry.toLowerCase()
    const current = counts.get(key) || {
      country: rawCountry,
      count: 0,
      coordsList: [],
    }
    current.count += 1
    const coords = getScoopCoords(item)
    if (coords) {
      current.coordsList.push([coords.lat, coords.lng])
    }
    counts.set(key, current)
  }

  let winner = null
  for (const entry of counts.values()) {
    if (!winner || entry.count > winner.count) {
      winner = entry
    }
  }
  return winner
}

function isComboCheckIn(item) {
  if (item?.flavor_breakdown?.mode === 'combo') return true
  if (item?.flavor_breakdown?.mode === 'individual') return false
  return Boolean(item?.flavors?.name?.includes(' + '))
}

function getCheckInSummaryTitle(item) {
  const entries = getCheckInFlavorEntries(item)
  if (item?.flavor_breakdown?.mode === 'individual' && entries.length > 1) {
    return entries.map((e) => e.name).join(' + ')
  }
  return item?.flavors?.name || entries[0]?.name || 'Scoop'
}

function buildScoopStackEntries(checkIns) {
  const entries = []
  for (const item of checkIns) {
    const flavorEntries = getCheckInFlavorEntries(item)
    const isIndividual =
      item?.flavor_breakdown?.mode === 'individual' && flavorEntries.length > 1

    if (isIndividual) {
      flavorEntries.forEach((f, idx) => {
        entries.push({
          stackId: `${item.id}-${f.id || idx}`,
          checkIn: item,
          flavorName: f.name,
          baseStyle: f.baseStyle || item.flavors?.base_style || '',
          rating: Number(f.rating ?? item.rating ?? 0),
          isCombo: false,
        })
      })
    } else {
      entries.push({
        stackId: `${item.id}-single`,
        checkIn: item,
        flavorName: item.flavors?.name || flavorEntries[0]?.name || 'Scoop',
        baseStyle: item.flavors?.base_style || flavorEntries[0]?.baseStyle || '',
        rating: Number(item.rating ?? 0),
        isCombo: isComboCheckIn(item),
      })
    }
  }
  return entries
}

function PastScoopSocialRow({
  item,
  summaryTitle,
  currentUserId,
  onSelectUser,
  onOpenReactions,
  onMutated,
}) {
  const [showComments, setShowComments] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [postingComment, setPostingComment] = useState(false)
  const [reacting, setReacting] = useState(false)

  const pressTimerRef = useRef(null)
  const pressTriggeredRef = useRef(false)

  useEffect(() => {
    return () => {
      if (pressTimerRef.current) clearTimeout(pressTimerRef.current)
    }
  }, [])

  const reactions = Array.isArray(item.reactions) ? item.reactions : []
  const comments = Array.isArray(item.comments) ? item.comments : []
  const hasScooped = Boolean(currentUserId) && reactions.some((r) => r.user_id === currentUserId)

  function clearPressTimer() {
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
    }
  }

  function handlePillPointerDown(e) {
    e.stopPropagation()
    pressTriggeredRef.current = false
    clearPressTimer()
    pressTimerRef.current = setTimeout(() => {
      pressTriggeredRef.current = true
      onOpenReactions(item.id, summaryTitle)
    }, 450)
  }

  async function handleToggleScoop() {
    if (!currentUserId || reacting) return
    setReacting(true)
    try {
      if (hasScooped) {
        await supabase
          .from('reactions')
          .delete()
          .eq('checkin_id', item.id)
          .eq('user_id', currentUserId)
      } else {
        await supabase
          .from('reactions')
          .insert({ checkin_id: item.id, user_id: currentUserId })
      }
      if (onMutated) onMutated()
    } finally {
      setReacting(false)
    }
  }

  async function handleAddComment(e) {
    e.preventDefault()
    const body = commentText.trim()
    if (!body || !currentUserId || postingComment) return
    setPostingComment(true)
    try {
      const { error } = await supabase.from('comments').insert({
        checkin_id: item.id,
        user_id: currentUserId,
        body,
      })
      if (!error) {
        setCommentText('')
        setShowComments(true)
        if (onMutated) onMutated()
      }
    } finally {
      setPostingComment(false)
    }
  }

  return (
    <div className="pt-1.5 border-t border-pink-100/70 space-y-2">
      <div className="flex items-center gap-2">
        <div
          onPointerDown={handlePillPointerDown}
          onPointerUp={clearPressTimer}
          onPointerLeave={clearPressTimer}
          onPointerCancel={clearPressTimer}
          onContextMenu={(e) => {
            e.preventDefault()
            onOpenReactions(item.id, summaryTitle)
          }}
          className={`inline-flex items-center rounded-full text-[11px] font-bold border transition overflow-hidden select-none ${
            hasScooped
              ? 'bg-pink-500 text-white border-pink-500'
              : 'bg-pink-50/70 text-pink-700 border-pink-200'
          }`}
        >
          <button
            type="button"
            disabled={reacting || !currentUserId}
            onClick={() => {
              if (pressTriggeredRef.current) {
                pressTriggeredRef.current = false
                return
              }
              handleToggleScoop()
            }}
            className={`px-2.5 py-1 transition disabled:opacity-50 ${
              hasScooped ? 'hover:bg-pink-600' : 'hover:bg-pink-100'
            }`}
          >
            Scoop! 🍦
          </button>

          <button
            type="button"
            onClick={() => {
              if (pressTriggeredRef.current) {
                pressTriggeredRef.current = false
                return
              }
              onOpenReactions(item.id, summaryTitle)
            }}
            title="See who clicked Scoop!"
            className={`pr-2.5 pl-1.5 py-1 border-l transition ${
              hasScooped
                ? 'border-pink-400/70 hover:bg-pink-600'
                : 'border-pink-200 hover:bg-pink-100'
            }`}
          >
            {reactions.length}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowComments((prev) => !prev)}
          className="px-2.5 py-1 rounded-full text-[11px] font-semibold border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 flex items-center gap-1"
        >
          <MessageCircle className="w-3 h-3" />
          <span>{comments.length}</span>
        </button>
      </div>

      {showComments && (
        <div className="space-y-1.5 pt-1">
          {comments.length === 0 ? (
            <p className="text-[11px] text-gray-400">No comments yet.</p>
          ) : (
            <ul className="space-y-1">
              {comments.map((c) => (
                <li
                  key={c.id}
                  className="text-[11px] bg-white rounded-xl px-2.5 py-1.5 border border-gray-100"
                >
                  <button
                    type="button"
                    onClick={() => onSelectUser && onSelectUser(c.user_id)}
                    className="font-bold text-gray-800 hover:text-pink-600 hover:underline focus:outline-none"
                  >
                    @{c.profiles?.username || 'scooper'}
                  </button>
                  <span className="font-bold text-gray-800">: </span>
                  <span className="text-gray-700">{c.body}</span>
                </li>
              ))}
            </ul>
          )}

          {currentUserId && (
            <form onSubmit={handleAddComment} className="flex gap-1.5">
              <input
                type="text"
                placeholder="Write a comment..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-[11px] focus:outline-none focus:ring-2 focus:ring-pink-400"
              />
              <button
                type="submit"
                disabled={postingComment || !commentText.trim()}
                className="px-2.5 py-1.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-[11px] font-semibold disabled:opacity-40 flex items-center gap-1"
              >
                <Send className="w-3 h-3" />
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  )
}

function ScoopsWorldMapModal({ title, scoops, countriesList, onClose }) {
  const mapContainerRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const markersLayerRef = useRef(null)
  const currentLocLayerRef = useRef(null)
  const topCountryBoundsRef = useRef([])
  const geocodedCountryCenterRef = useRef(null)
  const hasCenteredOnOpenRef = useRef(false)

  const [selectedCountry, setSelectedCountry] = useState('all')
  const [locatingUser, setLocatingUser] = useState(false)
  const [mapNotice, setMapNotice] = useState('')

  const topCountryInfo = useMemo(() => getTopScoopCountry(scoops), [scoops])

  const pinnedScoops = useMemo(() => {
    return scoops
      .map((item) => ({ item, coords: getScoopCoords(item) }))
      .filter(({ item, coords }) => {
        if (!coords) return false
        if (selectedCountry === 'all') return true
        return (item.flavors?.makers?.country || '').trim() === selectedCountry
      })
  }, [scoops, selectedCountry])

  const applyDefaultMapView = useCallback(
    (animate = true) => {
      const map = mapInstanceRef.current
      if (!map) return

      if (selectedCountry === 'all') {
        const countryCoords = topCountryBoundsRef.current
        if (countryCoords && countryCoords.length === 1) {
          map.setView(countryCoords[0], 6, { animate })
          return
        }
        if (countryCoords && countryCoords.length > 1) {
          map.fitBounds(L.latLngBounds(countryCoords), {
            padding: [36, 36],
            maxZoom: 8,
            animate,
          })
          return
        }
        if (geocodedCountryCenterRef.current) {
          map.setView(geocodedCountryCenterRef.current, 5, { animate })
          return
        }
      }

      const allPinnedLatLngs = pinnedScoops.map(({ coords }) => [coords.lat, coords.lng])
      if (allPinnedLatLngs.length === 1) {
        map.setView(allPinnedLatLngs[0], 9, { animate })
      } else if (allPinnedLatLngs.length > 1) {
        map.fitBounds(L.latLngBounds(allPinnedLatLngs), {
          padding: [36, 36],
          maxZoom: 12,
          animate,
        })
      } else {
        map.setView([25, 10], 2, { animate })
      }
    },
    [pinnedScoops, selectedCountry]
  )

  const handleGoToCurrentLocation = useCallback(() => {
    const map = mapInstanceRef.current
    if (!map) return

    if (!navigator.geolocation) {
      setMapNotice('Geolocation is not supported in this browser.')
      return
    }

    setMapNotice('')
    setLocatingUser(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords
        setLocatingUser(false)
        if (currentLocLayerRef.current) {
          currentLocLayerRef.current.clearLayers()
          L.circleMarker([latitude, longitude], {
            radius: 8,
            color: '#1d4ed8',
            weight: 2.5,
            fillColor: '#3b82f6',
            fillOpacity: 0.95,
          })
            .bindPopup('<strong>Your Current Location</strong>')
            .addTo(currentLocLayerRef.current)
        }
        map.setView([latitude, longitude], 12, { animate: true })
      },
      () => {
        setLocatingUser(false)
        setMapNotice('Could not access your current location.')
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }, [])

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return

    const initialCenter = topCountryInfo?.coordsList?.[0] ?? [25, 10]
    const initialZoom = topCountryInfo?.coordsList?.length ? 5 : 2

    const map = L.map(mapContainerRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      minZoom: 2,
      worldCopyJump: true,
    })

    const cartoApiKey = (import.meta.env.VITE_CARTO_API_KEY || '').trim()
    const cartoTileUrl = cartoApiKey
      ? `https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoApiKey)}`
      : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png'

    L.tileLayer(cartoTileUrl, {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(map)

    const markersLayer = L.layerGroup().addTo(map)
    const currentLocLayer = L.layerGroup().addTo(map)
    mapInstanceRef.current = map
    markersLayerRef.current = markersLayer
    currentLocLayerRef.current = currentLocLayer

    return () => {
      map.remove()
      mapInstanceRef.current = null
      markersLayerRef.current = null
      currentLocLayerRef.current = null
    }
  }, [topCountryInfo])

  useEffect(() => {
    let active = true
    geocodedCountryCenterRef.current = null

    async function resolveTopCountryFallback() {
      if (
        !topCountryInfo?.country ||
        (topCountryInfo.coordsList && topCountryInfo.coordsList.length > 0)
      ) {
        return
      }
      const results = await geocodeLocationQuery(topCountryInfo.country)
      const match = Array.isArray(results)
        ? results.find((r) => hasValidCoords(r.lat, r.lng))
        : null
      if (active && match && mapInstanceRef.current) {
        geocodedCountryCenterRef.current = [match.lat, match.lng]
        if (selectedCountry === 'all') {
          mapInstanceRef.current.setView([match.lat, match.lng], 5, { animate: false })
        }
      }
    }

    resolveTopCountryFallback()
    return () => {
      active = false
    }
  }, [topCountryInfo, selectedCountry])

  useEffect(() => {
    const map = mapInstanceRef.current
    const markersLayer = markersLayerRef.current
    if (!map || !markersLayer) return

    markersLayer.clearLayers()
    const topCountryLatLngs = []

    pinnedScoops.forEach(({ item, coords }) => {
      const itemCountry = String(item?.flavors?.makers?.country || '').trim()
      if (
        topCountryInfo?.country &&
        itemCountry.toLowerCase() === topCountryInfo.country.toLowerCase()
      ) {
        topCountryLatLngs.push([coords.lat, coords.lng])
      }

      const marker = L.circleMarker([coords.lat, coords.lng], {
        radius: 8,
        color: '#9d174d',
        weight: 2,
        fillColor: '#ec4899',
        fillOpacity: 0.9,
      })

      const locationText = formatStoreAddress(item)

      const dateLabel = item.created_at
        ? new Date(item.created_at).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : ''

      const entries = getCheckInFlavorEntries(item)
      const isIndividual =
        item?.flavor_breakdown?.mode === 'individual' && entries.length > 1
      const avgVal = isIndividual
        ? formatCheckInRating(
            entries.reduce((sum, f) => sum + Number(f.rating || 0), 0) / entries.length
          )
        : formatCheckInRating(item.rating)

      const flavorHtml = isIndividual
        ? entries
            .map(
              (e) =>
                `<div><strong>${escapeHtml(e.name)}</strong> <span style="color:#db2777;font-weight:700">${Number(e.rating).toFixed(1)}★</span></div>`
            )
            .join('')
        : `<strong>${escapeHtml(getCheckInSummaryTitle(item))}</strong>`

      const ratingLine = isIndividual
        ? `<div style="margin-top:3px;font-weight:700;color:#db2777">Avg ${avgVal} / 5.0 🍦</div>`
        : `<div style="margin-top:3px;font-weight:700;color:#db2777">${avgVal} / 5.0 🍦</div>`

      const popupHtml = [
        `<div style="min-width:150px">`,
        flavorHtml,
        `<div>${escapeHtml(item.flavors?.makers?.name || '')}</div>`,
        locationText ? `<div style="color:#6b7280;font-size:11px">${escapeHtml(locationText)}</div>` : '',
        ratingLine,
        dateLabel ? `<div style="color:#9ca3af;font-size:10px">${escapeHtml(dateLabel)}</div>` : '',
        `</div>`,
      ]
        .filter(Boolean)
        .join('')

      marker.bindPopup(popupHtml)
      marker.addTo(markersLayer)
    })

    topCountryBoundsRef.current = topCountryLatLngs
    const shouldAnimate = hasCenteredOnOpenRef.current
    hasCenteredOnOpenRef.current = true
    applyDefaultMapView(shouldAnimate)
  }, [pinnedScoops, topCountryInfo, applyDefaultMapView])

  return (
    <div className="fixed inset-0 z-[1200] isolate bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="relative z-10 bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-3xl p-5 shadow-xl space-y-3.5">
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-gray-100">
          <div>
            <h3 className="text-base font-extrabold text-gray-900 flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-pink-500" />
              <span>{title}</span>
            </h3>
            <p className="text-[11px] text-gray-500">
              {pinnedScoops.length} pinned {pinnedScoops.length === 1 ? 'scoop' : 'scoops'} across{' '}
              {countriesList.length} {countriesList.length === 1 ? 'country' : 'countries'}
              {topCountryInfo && selectedCountry === 'all'
                ? ` • Centered on ${topCountryInfo.country} (${topCountryInfo.count})`
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleGoToCurrentLocation}
              disabled={locatingUser}
              className="px-2.5 py-1.5 rounded-xl border border-pink-200 bg-pink-50 hover:bg-pink-100 text-pink-700 text-[11px] font-bold flex items-center gap-1 transition disabled:opacity-50"
            >
              {locatingUser ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Navigation className="w-3.5 h-3.5" />
              )}
              <span>My Location</span>
            </button>
            <button
              type="button"
              onClick={() => applyDefaultMapView(true)}
              className="px-2.5 py-1.5 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 text-[11px] font-bold flex items-center gap-1 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset View</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {mapNotice && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">
            {mapNotice}
          </p>
        )}

        {countriesList.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCountry('all')}
              className={`px-3 py-1 rounded-full text-xs font-bold border shrink-0 transition ${
                selectedCountry === 'all'
                  ? 'bg-pink-500 text-white border-pink-500'
                  : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-pink-50'
              }`}
            >
              All Countries ({countriesList.length})
            </button>
            {countriesList.map((country) => (
              <button
                key={country}
                type="button"
                onClick={() => setSelectedCountry(country)}
                className={`px-3 py-1 rounded-full text-xs font-bold border shrink-0 transition ${
                  selectedCountry === country
                    ? 'bg-pink-500 text-white border-pink-500'
                    : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-pink-50'
                }`}
              >
                {country}
              </button>
            ))}
          </div>
        )}

        <div className="relative z-0 overflow-hidden rounded-2xl border border-pink-100">
          <div ref={mapContainerRef} className="h-[380px] w-full" />
        </div>

        {pinnedScoops.length === 0 && (
          <p className="text-xs text-center text-gray-500">
            No coordinates saved for these scoops yet.
          </p>
        )}
      </div>
    </div>
  )
}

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

function ScoopEntryHeader({ item }) {
  const flavorEntries = getCheckInFlavorEntries(item)
  const isIndividualBreakdown =
    item?.flavor_breakdown?.mode === 'individual' && flavorEntries.length > 1
  const isCombo = isComboCheckIn(item)
  const formattedAddress = formatStoreAddress(item)

  return (
    <div className="min-w-0">
      {isIndividualBreakdown ? (
        <div className="flex flex-wrap gap-1 mb-0.5">
          {flavorEntries.map((entry) => (
            <span
              key={entry.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-bold text-gray-800"
            >
              <span>{entry.name}</span>
              <span className="text-pink-600">{Number(entry.rating).toFixed(1)}★</span>
            </span>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-1.5 flex-wrap">
          <p className="text-xs font-extrabold text-gray-900 truncate">
            {item.flavors?.name || flavorEntries[0]?.name}
          </p>
          {isCombo && (
            <span className="px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-bold text-pink-700 shrink-0">
              Combo Scoop
            </span>
          )}
        </div>
      )}
      <p className="text-[11px] font-medium text-pink-600 truncate">
        {item.flavors?.makers?.name}
        {formattedAddress ? ` • ${formattedAddress}` : ''}
      </p>
    </div>
  )
}

export default function ProfileView({
  userId,
  currentUserId,
  profile,
  checkIns,
  ownCheckIns,
  reactionsGivenCount: propReactionsGivenCount,
  commentsGivenCount: propCommentsGivenCount,
  onRefreshBadgeContext,
  followingIds = [],
  onFollowChange,
  onSelectUser,
  onBack,
  onProfileUpdated,
  onOpenFriends,
  onRefreshFeed,
  seenBadgeKeys = [],
  onMarkBadgesSeen,
}) {
  const isOwnProfile = !currentUserId || userId === currentUserId

  const [viewedProfile, setViewedProfile] = useState(profile || null)
  const [loadingProfile, setLoadingProfile] = useState(!profile)
  const [followBusy, setFollowBusy] = useState(false)
  const [theirFollowingCount, setTheirFollowingCount] = useState(0)
  const [showFollowingModal, setShowFollowingModal] = useState(false)
  const [reactionsTarget, setReactionsTarget] = useState(null)
  const [localReactionsGivenCount, setLocalReactionsGivenCount] = useState(0)
  const [localCommentsGivenCount, setLocalCommentsGivenCount] = useState(0)
  const [badgeRefreshVersion, setBadgeRefreshVersion] = useState(0)

  const [profileTab, setProfileTab] = useState('overview')
  const [selectedStackBucket, setSelectedStackBucket] = useState(null)
  const [showWorldMapModal, setShowWorldMapModal] = useState(false)
  const [sortBy, setSortBy] = useState('recent')
  const [searchQuery, setSearchQuery] = useState('')
  const [minRating, setMinRating] = useState('all')
  const [makerFilter, setMakerFilter] = useState('all')
  const [vesselFilter, setVesselFilter] = useState('all')
  const [styleFilter, setStyleFilter] = useState('all')
  const [noteFilter, setNoteFilter] = useState('all')
  const [comboOnly, setComboOnly] = useState(false)
  const [onlyWithPhotos, setOnlyWithPhotos] = useState(false)
  const [showFilters, setShowFilters] = useState(true)

  const [userCheckIns, setUserCheckIns] = useState([])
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
    setSelectedStackBucket(null)
    setProfileTab('overview')
    setShowFollowingModal(false)
    setReactionsTarget(null)
    setSearchQuery('')
    setMinRating('all')
    setMakerFilter('all')
    setVesselFilter('all')
    setStyleFilter('all')
    setNoteFilter('all')
    setComboOnly(false)
    setOnlyWithPhotos(false)
  }, [userId])

  useEffect(() => {
    if (profile && isOwnProfile) {
      setViewedProfile(profile)
      setDisplayName(profile.display_name || '')
      setAvatarUrl(profile.avatar_url || '')
      setLoadingProfile(false)
    } else if (userId) {
      let active = true
      setLoadingProfile(true)

      supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()
        .then(({ data }) => {
          if (!active) return
          if (data) {
            setViewedProfile(data)
            setDisplayName(data.display_name || '')
            setAvatarUrl(data.avatar_url || '')
          }
          setLoadingProfile(false)
        })

      if (!isOwnProfile) {
        supabase
          .from('follows')
          .select('following_id', { count: 'exact', head: true })
          .eq('follower_id', userId)
          .then(({ count }) => {
            if (active && typeof count === 'number') {
              setTheirFollowingCount(count)
            }
          })
      }

      return () => {
        active = false
      }
    }
  }, [userId, profile, isOwnProfile])

  const loadSocialCounts = useCallback(async () => {
    if (!userId) return
    if (isOwnProfile && typeof onRefreshBadgeContext === 'function') {
      onRefreshBadgeContext()
    }
    const [reactionsRes, commentsRes] = await Promise.all([
      supabase
        .from('reactions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId),
      supabase
        .from('comments')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId),
    ])

    if (typeof reactionsRes.count === 'number') {
      setLocalReactionsGivenCount(reactionsRes.count)
    }
    if (typeof commentsRes.count === 'number') {
      setLocalCommentsGivenCount(commentsRes.count)
    }
    setBadgeRefreshVersion((v) => v + 1)
  }, [userId, isOwnProfile, onRefreshBadgeContext])

  useEffect(() => {
    loadSocialCounts()
  }, [loadSocialCounts, checkIns, followingIds])

  const loadAllUserCheckIns = useCallback(async () => {
    if (!userId) return
    setLoadingScoops(true)

    let baseRows = null
    if (isOwnProfile && Array.isArray(ownCheckIns)) {
      baseRows = ownCheckIns
    } else {
      const { data, error } = await supabase
        .from('check_ins')
        .select(`
          *,
          flavors (
            name,
            base_style,
            makers (name, address, type, city, country, lat, lng)
          )
        `)
        .eq('user_id', userId)
        .order('created_at', { ascending: false })

      if (!error && Array.isArray(data)) {
        baseRows = data
      }
    }

    if (Array.isArray(baseRows)) {
      const checkInIds = baseRows.map((c) => c.id).filter(Boolean)

      if (checkInIds.length === 0) {
        setUserCheckIns([])
        setBadgeRefreshVersion((v) => v + 1)
        setLoadingScoops(false)
        return
      }

      const [reactionsRes, commentsRes] = await Promise.all([
        supabase
          .from('reactions')
          .select('id, checkin_id, user_id')
          .in('checkin_id', checkInIds),
        supabase
          .from('comments')
          .select('id, checkin_id, user_id, body, created_at')
          .in('checkin_id', checkInIds)
          .order('created_at', { ascending: true }),
      ])

      const commentRows = Array.isArray(commentsRes.data) ? commentsRes.data : []
      const commenterIds = Array.from(
        new Set(commentRows.map((c) => c.user_id).filter(Boolean))
      )

      let profileById = new Map()
      if (commenterIds.length > 0) {
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('id, username, display_name')
          .in('id', commenterIds)
        profileById = new Map((profilesData || []).map((p) => [p.id, p]))
      }

      const reactionsByCheckIn = new Map()
      for (const r of reactionsRes.data || []) {
        const list = reactionsByCheckIn.get(r.checkin_id) || []
        list.push(r)
        reactionsByCheckIn.set(r.checkin_id, list)
      }

      const commentsByCheckIn = new Map()
      for (const c of commentRows) {
        const list = commentsByCheckIn.get(c.checkin_id) || []
        list.push({
          ...c,
          profiles: profileById.get(c.user_id) || null,
        })
        commentsByCheckIn.set(c.checkin_id, list)
      }

      const enriched = baseRows.map((row) => ({
        ...row,
        reactions: reactionsByCheckIn.get(row.id) || [],
        comments: commentsByCheckIn.get(row.id) || [],
      }))

      setUserCheckIns(enriched)
      setBadgeRefreshVersion((v) => v + 1)
    }
    setLoadingScoops(false)
  }, [userId, isOwnProfile, ownCheckIns])

  useEffect(() => {
    loadAllUserCheckIns()
  }, [loadAllUserCheckIns, checkIns])

  const effectiveFollowingCount = isOwnProfile ? followingIds.length : theirFollowingCount
  const effectiveReactionsGivenCount =
    isOwnProfile && typeof propReactionsGivenCount === 'number'
      ? propReactionsGivenCount
      : localReactionsGivenCount
  const effectiveCommentsGivenCount =
    isOwnProfile && typeof propCommentsGivenCount === 'number'
      ? propCommentsGivenCount
      : localCommentsGivenCount

  const evaluatedBadges = useMemo(() => {
    void badgeRefreshVersion
    return evaluateBadges({
      checkIns: userCheckIns,
      followingCount: effectiveFollowingCount,
      reactionsGivenCount: effectiveReactionsGivenCount,
      commentsGivenCount: effectiveCommentsGivenCount,
    })
  }, [
    userCheckIns,
    effectiveFollowingCount,
    effectiveReactionsGivenCount,
    effectiveCommentsGivenCount,
    badgeRefreshVersion,
  ])

  const seenBadgeSet = useMemo(
    () => new Set(Array.isArray(seenBadgeKeys) ? seenBadgeKeys : []),
    [seenBadgeKeys]
  )

  const unseenBadgeKeys = useMemo(
    () =>
      evaluatedBadges
        .filter((b) => b.unlocked && !seenBadgeSet.has(getBadgeUnlockKey(b)))
        .map((b) => getBadgeUnlockKey(b)),
    [evaluatedBadges, seenBadgeSet]
  )

  async function handleToggleFollow() {
    if (isOwnProfile || !currentUserId || !userId || followBusy) return
    setFollowBusy(true)
    const isFollowing = followingIds.includes(userId)

    try {
      if (isFollowing) {
        const { error } = await supabase
          .from('follows')
          .delete()
          .eq('follower_id', currentUserId)
          .eq('following_id', userId)
        if (!error) {
          setBadgeRefreshVersion((v) => v + 1)
          if (onFollowChange) onFollowChange()
        }
      } else {
        const { error } = await supabase
          .from('follows')
          .insert({ follower_id: currentUserId, following_id: userId })
        if (!error) {
          setBadgeRefreshVersion((v) => v + 1)
          if (onFollowChange) onFollowChange()
        }
      }
    } finally {
      setFollowBusy(false)
    }
  }

  async function handleDeleteScoop(scoopId, flavorLabel) {
    if (!isOwnProfile) return
    const confirmed = window.confirm(
      `Delete your scoop of "${flavorLabel || 'this flavor'}"? This cannot be undone.`
    )
    if (!confirmed) return

    setDeletingId(scoopId)
    const { error } = await supabase
      .from('check_ins')
      .delete()
      .eq('id', scoopId)
      .eq('user_id', currentUserId)

    setDeletingId(null)

    if (error) {
      alert(`Could not delete scoop: ${error.message}`)
      return
    }

    setUserCheckIns((prev) => prev.filter((item) => item.id !== scoopId))
    setBadgeRefreshVersion((v) => v + 1)
    if (typeof onRefreshBadgeContext === 'function') {
      onRefreshBadgeContext()
    }
    if (onRefreshFeed) {
      onRefreshFeed()
    }
  }

  const availableMakers = Array.from(
    new Set(userCheckIns.map((c) => c.flavors?.makers?.name).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b))

  const availableVessels = Array.from(
    new Set(userCheckIns.map((c) => c.vessel).filter(Boolean))
  ).sort()

  const availableStyles = Array.from(
    new Set(userCheckIns.map((c) => c.flavors?.base_style).filter(Boolean))
  ).sort()

  const availableNotes = Array.from(
    new Set(
      userCheckIns.flatMap((c) =>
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
    comboOnly,
    onlyWithPhotos,
  ].filter(Boolean).length

  function resetFilters() {
    setSearchQuery('')
    setMinRating('all')
    setMakerFilter('all')
    setVesselFilter('all')
    setStyleFilter('all')
    setNoteFilter('all')
    setComboOnly(false)
    setOnlyWithPhotos(false)
  }

  const filteredCheckIns = userCheckIns.filter((item) => {
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase()
      const breakdownNames = getCheckInFlavorEntries(item).map((e) => e.name)
      const haystack = [
        item.flavors?.name,
        ...breakdownNames,
        item.flavors?.makers?.name,
        item.flavors?.makers?.address,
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

    if (comboOnly && !isComboCheckIn(item)) {
      return false
    }

    if (onlyWithPhotos && !item.photo_url) {
      return false
    }

    return true
  })

  const sortedCheckIns = [...filteredCheckIns].sort((a, b) => {
    if (sortBy === 'highest') {
      return Number(b.rating) - Number(a.rating)
    }
    if (sortBy === 'lowest') {
      return Number(a.rating) - Number(b.rating)
    }
    return new Date(b.created_at) - new Date(a.created_at)
  })

  const stackEntries = buildScoopStackEntries(userCheckIns)

  const stackBucketScoops = selectedStackBucket
    ? stackEntries
        .filter((entry) => entry.rating.toFixed(1) === selectedStackBucket)
        .sort((a, b) => new Date(b.checkIn.created_at) - new Date(a.checkIn.created_at))
    : []

  const avgRating =
    userCheckIns.length > 0
      ? (
          userCheckIns.reduce((sum, item) => sum + Number(item.rating), 0) / userCheckIns.length
        ).toFixed(2)
      : '—'

  const topVessel = getTopValue(userCheckIns, (c) => c.vessel)
  const favoriteConeType = getTopValue(
    userCheckIns.filter((c) => (c.vessel || '').toLowerCase().includes('cone')),
    (c) => c.vessel
  )
  const topStyle = getTopValue(userCheckIns, (c) => c.flavors?.base_style)

  const countries = new Set(
    userCheckIns
      .filter((c) => !isCheckInAtHome(c))
      .map((c) => (c.flavors?.makers?.country || '').trim())
      .filter(Boolean)
  )
  const countriesList = Array.from(countries).sort((a, b) => a.localeCompare(b))

  const ratingCounts = Object.fromEntries(RATING_BUCKETS.map((b) => [b, 0]))
  for (const entry of stackEntries) {
    const key = entry.rating.toFixed(1)
    if (Object.prototype.hasOwnProperty.call(ratingCounts, key)) {
      ratingCounts[key] += 1
    }
  }
  const maxBucketCount = Math.max(1, ...Object.values(ratingCounts))
  const towerScoops = [...RATING_BUCKETS].reverse()

  async function handleSaveProfile(e) {
    e.preventDefault()
    if (!isOwnProfile) return
    setErrorMsg('')
    setSavedBanner(false)
    setSaving(true)

    try {
      let nextAvatarUrl = avatarUrl || null

      if (avatarFile) {
        const compressed = await compressScoopImage(avatarFile, 512, 0.8)
        const filePath = `avatars/${currentUserId}-${Date.now()}.jpg`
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
        .eq('id', currentUserId)

      if (updateError) throw updateError

      setAvatarUrl(nextAvatarUrl || '')
      setAvatarFile(null)
      setSavedBanner(true)
      if (onProfileUpdated) onProfileUpdated()
    } catch (err) {
      setErrorMsg(err.message)
    } finally {
      setSaving(false)
    }
  }

  const activeName =
    displayName ||
    viewedProfile?.display_name ||
    (viewedProfile?.username ? `@${viewedProfile.username}` : 'Scooper')
  const firstPossessive = isOwnProfile
    ? 'Your'
    : `${viewedProfile?.display_name || viewedProfile?.username || 'Their'}'s`
  const historyTabLabel = isOwnProfile
    ? `My Past Scoops (${userCheckIns.length})`
    : `Past Scoops (${userCheckIns.length})`
  const isFollowingViewedUser = !isOwnProfile && followingIds.includes(userId)

  if (loadingProfile && !viewedProfile) {
    return (
      <div className="bg-white rounded-2xl border border-pink-100 p-6 text-center text-xs text-gray-400">
        Loading scooper profile...
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {!isOwnProfile && onBack && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-pink-100 text-xs font-bold text-gray-700 hover:bg-pink-50 hover:text-pink-700 transition shadow-2xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Feed</span>
          </button>
        </div>
      )}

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
          {historyTabLabel}
        </button>
      </div>

      {profileTab === 'overview' ? (
        <>
          {/* Profile Header */}
          <section className="bg-white rounded-2xl border border-pink-100 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-4 min-w-0">
                <div className="relative shrink-0">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt={activeName}
                      className="w-16 h-16 rounded-2xl object-cover border border-pink-200"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-2xl bg-pink-100 text-pink-600 font-extrabold text-xl flex items-center justify-center">
                      {(viewedProfile?.display_name || viewedProfile?.username || 'S')[0].toUpperCase()}
                    </div>
                  )}

                  {isOwnProfile && (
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
                  )}
                </div>

                <div className="min-w-0">
                  <h2 className="text-lg font-extrabold text-gray-900 truncate">{activeName}</h2>
                  {viewedProfile?.username && (
                    <p className="text-xs text-gray-500 truncate">@{viewedProfile.username}</p>
                  )}
                </div>
              </div>

              {!isOwnProfile && (
                <button
                  type="button"
                  disabled={followBusy}
                  onClick={handleToggleFollow}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 transition disabled:opacity-50 ${
                    isFollowingViewedUser
                      ? 'bg-pink-100 text-pink-700 hover:bg-pink-200'
                      : 'bg-pink-500 text-white hover:bg-pink-600 shadow-2xs'
                  }`}
                >
                  {isFollowingViewedUser ? (
                    <>
                      <UserCheck className="w-3.5 h-3.5" /> Following
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-3.5 h-3.5" /> Follow
                    </>
                  )}
                </button>
              )}
            </div>

            {isOwnProfile && (
              <>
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
              </>
            )}
          </section>

          {/* Scoop Stats Grid */}
          <section className="grid grid-cols-2 gap-2.5">
            <div className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-gray-500">Avg Scoop&apos;d Rating</p>
              <p className="text-xl font-extrabold text-pink-600 mt-1">
                {avgRating === '—' ? '—' : `${avgRating} / 5.0 🍦`}
              </p>
            </div>

            {isOwnProfile ? (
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
            ) : (
              <button
                type="button"
                onClick={() => setShowFollowingModal(true)}
                className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs text-left hover:bg-pink-50/40 transition cursor-pointer"
              >
                <p className="text-[11px] font-semibold text-gray-500 flex items-center justify-between">
                  <span>Following</span>
                  <Users className="w-3.5 h-3.5 text-pink-500" />
                </p>
                <p className="text-xl font-extrabold text-gray-900 mt-1">{theirFollowingCount}</p>
                <p className="text-[10px] font-semibold text-pink-600 mt-0.5">
                  Tap to view following
                </p>
              </button>
            )}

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

            <button
              type="button"
              onClick={() => setShowWorldMapModal(true)}
              className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs text-left hover:bg-pink-50/40 transition cursor-pointer"
            >
              <p className="text-[11px] font-semibold text-gray-500 flex items-center justify-between">
                <span>Total Scoops &amp; Countries</span>
                <MapPin className="w-3.5 h-3.5 text-pink-500" />
              </p>
              <p className="text-sm font-extrabold text-gray-900 mt-1.5">
                {userCheckIns.length} scoops • {countries.size}{' '}
                {countries.size === 1 ? 'country' : 'countries'}
              </p>
              <p className="text-[10px] font-semibold text-pink-600 mt-0.5">
                Tap to view world map
              </p>
            </button>
          </section>

          {/* Scoop'd Stack */}
          <section className="bg-white rounded-2xl border border-pink-100 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-gray-900">
                  {firstPossessive} Scoop&apos;d Stack
                </h3>
                <p className="text-[11px] text-gray-500">
                  Tap any scoop tier to see those rated ice creams
                </p>
              </div>
              <span className="text-xs font-bold text-pink-600">{stackEntries.length} scoops</span>
            </div>

            {loadingScoops && userCheckIns.length === 0 ? (
              <p className="text-xs text-gray-400">Loading scoops...</p>
            ) : stackEntries.length === 0 ? (
              <p className="text-xs text-gray-400">
                {isOwnProfile
                  ? 'Log a scoop to start stacking your cone tower.'
                  : 'No scoops logged yet.'}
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
                    const isSelected = selectedStackBucket === bucket

                    return (
                      <button
                        key={bucket}
                        type="button"
                        onClick={() =>
                          setSelectedStackBucket((prev) => (prev === bucket ? null : bucket))
                        }
                        style={{ width: `${widthPct}%` }}
                        className={`h-8 rounded-full border px-3 flex items-center justify-between text-xs font-bold transition-all cursor-pointer hover:brightness-95 ${colorClass} ${
                          count === 0 ? 'opacity-50' : 'shadow-2xs'
                        } ${
                          isSelected ? 'ring-2 ring-pink-600 ring-offset-2 scale-[1.02] z-10' : ''
                        }`}
                      >
                        <span className="tabular-nums">{bucket}</span>
                        <span className="tabular-nums">
                          {count} {count === 1 ? 'scoop' : 'scoops'}
                        </span>
                      </button>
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

            {/* Selected Rating Tier Drill-Down List */}
            {selectedStackBucket && (
              <div className="pt-3 border-t border-pink-100 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold text-gray-900">
                      {selectedStackBucket} Rated Ice Creams ({stackBucketScoops.length})
                    </h4>
                    <p className="text-[11px] text-gray-500">
                      Every scoop rated {selectedStackBucket} / 5.0
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedStackBucket(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-200 text-[11px] font-bold text-gray-600 hover:bg-gray-50"
                  >
                    <X className="w-3 h-3" /> Close
                  </button>
                </div>

                {stackBucketScoops.length === 0 ? (
                  <p className="text-xs text-gray-400 py-3 text-center">
                    No ice creams rated {selectedStackBucket} yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {stackBucketScoops.map((entry) => {
                      const { checkIn: item, flavorName, baseStyle, rating, isCombo } = entry
                      const formattedAddress = formatStoreAddress(item)

                      return (
                        <div
                          key={entry.stackId}
                          className="rounded-xl border border-pink-100/80 bg-pink-50/20 p-3 flex items-start gap-3"
                        >
                          {item.photo_url ? (
                            <img
                              src={item.photo_url}
                              alt={flavorName}
                              className="w-12 h-12 rounded-lg object-cover shrink-0 border border-pink-100"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-pink-100/70 text-pink-500 flex items-center justify-center text-base shrink-0">
                              🍦
                            </div>
                          )}

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-xs font-extrabold text-gray-900 truncate">
                                    {flavorName}
                                  </p>
                                  {isCombo && (
                                    <span className="px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-bold text-pink-700 shrink-0">
                                      Combo Scoop
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] font-medium text-pink-600 truncate">
                                  {item.flavors?.makers?.name}
                                  {formattedAddress ? ` • ${formattedAddress}` : ''}
                                </p>
                              </div>
                              <span className="px-2 py-0.5 rounded-lg bg-pink-100 text-pink-700 font-extrabold text-[11px] shrink-0">
                                {rating.toFixed(1)} / 5.0
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-gray-500">
                              {baseStyle && (
                                <span className="px-1.5 py-0.5 rounded bg-pink-50 border border-pink-200 text-pink-700 font-medium">
                                  {baseStyle}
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

                            {isOwnProfile && (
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
                                  onClick={() => handleDeleteScoop(item.id, flavorName)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-[11px] font-bold text-red-600 hover:bg-red-50 hover:border-red-200 transition disabled:opacity-50"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{deletingId === item.id ? 'Deleting...' : 'Delete'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Award Badges */}
          <BadgesSection
            checkIns={userCheckIns}
            followingCount={effectiveFollowingCount}
            reactionsGivenCount={effectiveReactionsGivenCount}
            commentsGivenCount={effectiveCommentsGivenCount}
            refreshVersion={badgeRefreshVersion}
            unseenBadgeKeys={isOwnProfile ? unseenBadgeKeys : []}
            onMarkBadgesSeen={isOwnProfile ? onMarkBadgesSeen : undefined}
          />
        </>
      ) : (
        /* Past Scoops Tab with Filtering */
        <section className="bg-white rounded-2xl border border-pink-100 p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-gray-900">
                {isOwnProfile ? 'My Past Scoops' : `${firstPossessive} Past Scoops`}
              </h3>
              <p className="text-[11px] text-gray-500">
                Showing {sortedCheckIns.length} of {userCheckIns.length} scoops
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
                placeholder={isOwnProfile ? 'Search your Scoops!' : 'Search scoops...'}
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

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={comboOnly}
                      onChange={(e) => setComboOnly(e.target.checked)}
                      className="rounded border-gray-300 text-pink-500 focus:ring-pink-400"
                    />
                    <span>Combo scoops only</span>
                  </label>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyWithPhotos}
                      onChange={(e) => setOnlyWithPhotos(e.target.checked)}
                      className="rounded border-gray-300 text-pink-500 focus:ring-pink-400"
                    />
                    <span>Only scoops with photos</span>
                  </label>
                </div>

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
          {loadingScoops && userCheckIns.length === 0 ? (
            <p className="text-xs text-gray-400 py-4 text-center">
              Loading past scoops...
            </p>
          ) : userCheckIns.length === 0 ? (
            <p className="text-xs text-gray-400 py-4 text-center">
              {isOwnProfile
                ? "You haven't logged any scoops yet."
                : 'No scoops logged yet.'}
            </p>
          ) : sortedCheckIns.length === 0 ? (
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
              {sortedCheckIns.map((item) => {
                const summaryTitle = getCheckInSummaryTitle(item)
                const flavorEntries = getCheckInFlavorEntries(item)
                const isIndividualBreakdown =
                  item?.flavor_breakdown?.mode === 'individual' &&
                  flavorEntries.length > 1
                const displayedRating = isIndividualBreakdown
                  ? formatCheckInRating(
                      flavorEntries.reduce((sum, f) => sum + Number(f.rating || 0), 0) /
                        flavorEntries.length
                    )
                  : formatCheckInRating(item.rating)

                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-pink-100/80 bg-pink-50/20 p-3 flex items-start gap-3"
                  >
                    {item.photo_url ? (
                      <img
                        src={item.photo_url}
                        alt={summaryTitle}
                        className="w-14 h-14 rounded-lg object-cover shrink-0 border border-pink-100"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-lg bg-pink-100/70 text-pink-500 flex items-center justify-center text-lg shrink-0">
                        🍦
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <ScoopEntryHeader item={item} />
                        <span className="px-2 py-0.5 rounded-lg bg-pink-100 text-pink-700 font-extrabold text-[11px] shrink-0">
                          {isIndividualBreakdown ? `Avg ${displayedRating}` : displayedRating} / 5.0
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

                      <PastScoopSocialRow
                        item={item}
                        summaryTitle={summaryTitle}
                        currentUserId={currentUserId}
                        onSelectUser={onSelectUser}
                        onOpenReactions={(checkInId, title) =>
                          setReactionsTarget({ checkInId, title })
                        }
                        onMutated={() => {
                          loadAllUserCheckIns()
                          loadSocialCounts()
                          if (onRefreshFeed) {
                            onRefreshFeed()
                          }
                        }}
                      />

                      {/* Edit & Delete Actions (Own Profile Only) */}
                      {isOwnProfile && (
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
                            onClick={() => handleDeleteScoop(item.id, summaryTitle)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-[11px] font-bold text-red-600 hover:bg-red-50 hover:border-red-200 transition disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{deletingId === item.id ? 'Deleting...' : 'Delete'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {showFollowingModal && !isOwnProfile && (
        <FollowingListModal
          targetUserId={userId}
          targetLabel={activeName}
          onClose={() => setShowFollowingModal(false)}
          onSelectUser={(selectedId) => {
            if (onSelectUser) {
              onSelectUser(selectedId)
            }
          }}
        />
      )}

      {reactionsTarget && (
        <ScoopReactionsModal
          checkInId={reactionsTarget.checkInId}
          scoopTitle={reactionsTarget.title}
          onClose={() => setReactionsTarget(null)}
          onSelectUser={(selectedId) => {
            if (onSelectUser) {
              onSelectUser(selectedId)
            }
          }}
        />
      )}

      {showWorldMapModal && (
        <ScoopsWorldMapModal
          title={`${firstPossessive} World Scoop Map`}
          scoops={userCheckIns}
          countriesList={countriesList}
          onClose={() => setShowWorldMapModal(false)}
        />
      )}

      {isOwnProfile && editingScoop && (
        <EditCheckInModal
          item={editingScoop}
          userId={currentUserId}
          onClose={() => setEditingScoop(null)}
          onSaved={() => {
            setEditingScoop(null)
            loadAllUserCheckIns()
            loadSocialCounts()
            if (onRefreshFeed) {
              onRefreshFeed()
            }
          }}
        />
      )}
    </div>
  )
}