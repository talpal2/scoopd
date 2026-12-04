import { useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { supabase } from '../lib/supabase'
import {
  LocateFixed,
  MapPin,
  Navigation,
  Search,
  Store,
  X,
} from 'lucide-react'

// Fix default Leaflet marker icon paths in Vite builds
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
})

const DEFAULT_CENTER = [40.1106, -88.2073] // Urbana-Champaign fallback

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]

const overpassCache = new Map()
const geocodeCache = new Map()

function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180
  const R = 6371000
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)))
}

function formatDistance(meters) {
  if (meters == null || Number.isNaN(meters)) return 'Saved spot'
  const miles = meters / 1609.344
  if (miles < 0.1) return `${Math.round(meters * 3.28084)} ft`
  return `${miles.toFixed(1)} mi`
}

async function fetchFromMirror(endpoint, query, parentSignal, timeoutMs = 120000) {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  const onParentAbort = () => controller.abort()
  parentSignal?.addEventListener('abort', onParentAbort, { once: true })

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: `data=${encodeURIComponent(query)}`,
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`Overpass ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timeoutId)
    parentSignal?.removeEventListener('abort', onParentAbort)
  }
}

async function queryOverpassFast(lat, lon, radiusMeters, parentSignal) {
  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)},${radiusMeters}`
  if (overpassCache.has(cacheKey)) {
    return overpassCache.get(cacheKey)
  }

  const query = `
    [out:json][timeout:60];
    (
      node["amenity"="ice_cream"](around:${radiusMeters},${lat},${lon});
      way["amenity"="ice_cream"](around:${radiusMeters},${lat},${lon});
      node["shop"="ice_cream"](around:${radiusMeters},${lat},${lon});
      way["shop"="ice_cream"](around:${radiusMeters},${lat},${lon});
      node["cuisine"="ice_cream"](around:${radiusMeters},${lat},${lon});
      way["cuisine"="ice_cream"](around:${radiusMeters},${lat},${lon});
    );
    out center tags;
  `

  const json = await Promise.any(
    OVERPASS_ENDPOINTS.map((endpoint) =>
      fetchFromMirror(endpoint, query, parentSignal, 120000)
    )
  )

  overpassCache.set(cacheKey, json)
  return json
}

export default function NearbyParlorsView({ onSelectParlor }) {
  const mapContainerRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const markersLayerRef = useRef(null)
  const geocodeAbortRef = useRef(null)

  const [center, setCenter] = useState(DEFAULT_CENTER)
  const [placeLabel, setPlaceLabel] = useState('Urbana-Champaign, IL')
  const [searchInput, setSearchInput] = useState('')
  const [radiusMeters, setRadiusMeters] = useState(3200) // ~2 miles
  const [osmParlors, setOsmParlors] = useState([])
  const [loggedMakers, setLoggedMakers] = useState([])
  const [loadingPlace, setLoadingPlace] = useState(false)
  const [loadingParlors, setLoadingParlors] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [selectedId, setSelectedId] = useState(null)

  // Fetch saved makers once on mount
  useEffect(() => {
    let active = true
    async function loadMakers() {
      const { data } = await supabase
        .from('makers')
        .select('id, name, type, city, country')
        .order('name', { ascending: true })
      if (active && data) setLoggedMakers(data)
    }
    loadMakers()
    return () => {
      active = false
    }
  }, [])

  // Cancel any in-flight geocoding request on unmount
  useEffect(() => {
    return () => {
      geocodeAbortRef.current?.abort()
    }
  }, [])

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 14,
      zoomControl: true,
    })

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map)

    const layerGroup = L.layerGroup().addTo(map)
    mapInstanceRef.current = map
    markersLayerRef.current = layerGroup

    return () => {
      map.remove()
      mapInstanceRef.current = null
      markersLayerRef.current = null
    }
  }, [])

  // Query Overpass API only when center or radius changes (with AbortController + mirror racing + cache)
  useEffect(() => {
    const controller = new AbortController()
    const [lat, lon] = center

    async function fetchNearbyOsmParlors() {
      setLoadingParlors(true)
      setErrorMsg('')

      try {
        const json = await queryOverpassFast(lat, lon, radiusMeters, controller.signal)
        if (controller.signal.aborted) return

        const seen = new Set()
        const parsed = (json.elements || [])
          .map((el) => {
            const pLat = el.lat ?? el.center?.lat
            const pLon = el.lon ?? el.center?.lon
            if (typeof pLat !== 'number' || typeof pLon !== 'number') return null

            const name =
              el.tags?.name ||
              el.tags?.['name:en'] ||
              (el.tags?.shop === 'ice_cream'
                ? 'Unnamed Ice Cream Shop'
                : 'Unnamed Ice Cream Spot')
            const key = `${name.trim().toLowerCase()}-${pLat.toFixed(4)}-${pLon.toFixed(4)}`
            if (seen.has(key)) return null
            seen.add(key)

            const addressParts = [
              el.tags?.['addr:housenumber'],
              el.tags?.['addr:street'],
              el.tags?.['addr:city'],
            ].filter(Boolean)

            const tagHint =
              el.tags?.cuisine ||
              (el.tags?.shop === 'ice_cream' ? 'Ice Cream Shop' : 'Ice Cream / Gelato')

            return {
              id: `osm-${el.type}-${el.id}`,
              name,
              lat: pLat,
              lon: pLon,
              distanceMeters: haversineMeters(lat, lon, pLat, pLon),
              address: addressParts.join(' ') || tagHint,
              website: el.tags?.website || el.tags?.['contact:website'] || null,
            }
          })
          .filter(Boolean)
          .sort((a, b) => a.distanceMeters - b.distanceMeters)

        setOsmParlors(parsed)
      } catch (err) {
        if (err?.name === 'AbortError' || controller.signal.aborted) return
        setErrorMsg('Parlor search timed out or mirrors are busy. Try a smaller radius or retry.')
      } finally {
        if (!controller.signal.aborted) setLoadingParlors(false)
      }
    }

    fetchNearbyOsmParlors()
    return () => controller.abort()
  }, [center, radiusMeters])

  // Merge OSM results with Supabase makers locally without triggering Overpass again
  const parlors = useMemo(() => {
    const matchedMakerIds = new Set()

    const annotatedOsm = osmParlors.map((spot) => {
      const matchedMaker = loggedMakers.find(
        (m) => m.name.trim().toLowerCase() === spot.name.trim().toLowerCase()
      )
      if (matchedMaker) matchedMakerIds.add(matchedMaker.id)

      return {
        ...spot,
        source: matchedMaker ? 'both' : 'osm',
        loggedMaker: matchedMaker || null,
      }
    })

    const placeFirstPart = placeLabel.split(',')[0].trim().toLowerCase()
    const extraMakers = loggedMakers
      .filter((m) => !matchedMakerIds.has(m.id))
      .filter((m) => {
        if (!m.city && !m.country) return true
        if (!placeFirstPart || placeFirstPart === 'current location') return true
        const makerLocation = [m.city, m.country].filter(Boolean).join(', ').toLowerCase()
        return (
          makerLocation.includes(placeFirstPart) ||
          placeLabel.toLowerCase().includes((m.city || '').trim().toLowerCase())
        )
      })
      .map((m) => ({
        id: `maker-${m.id}`,
        source: 'scoopd',
        name: m.name,
        lat: null,
        lon: null,
        distanceMeters: null,
        address: [m.city, m.country].filter(Boolean).join(', ') || (m.type || "Scoop'd! Maker"),
        website: null,
        loggedMaker: m,
      }))

    return [...annotatedOsm, ...extraMakers].sort((a, b) => {
      if (a.distanceMeters == null && b.distanceMeters == null) {
        return a.name.localeCompare(b.name)
      }
      if (a.distanceMeters == null) return 1
      if (b.distanceMeters == null) return -1
      return a.distanceMeters - b.distanceMeters
    })
  }, [osmParlors, loggedMakers, placeLabel])

  // Sync map view and markers whenever center or parlors update
  useEffect(() => {
    const map = mapInstanceRef.current
    const layerGroup = markersLayerRef.current
    if (!map || !layerGroup) return

    map.setView(center, 14)
    layerGroup.clearLayers()

    L.circleMarker(center, {
      radius: 7,
      color: '#db2777',
      fillColor: '#ec4899',
      fillOpacity: 0.9,
      weight: 2,
    })
      .bindPopup(`<b>Search Area</b><br/>${placeLabel}`)
      .addTo(layerGroup)

    for (const parlor of parlors) {
      if (typeof parlor.lat !== 'number' || typeof parlor.lon !== 'number') continue

      const marker = L.marker([parlor.lat, parlor.lon]).addTo(layerGroup)
      const distText = formatDistance(parlor.distanceMeters)
      const loggedBadge = parlor.loggedMaker
        ? `<div style="margin-top:4px;color:#db2777;font-weight:700;">Logged in Scoop'd!</div>`
        : ''

      marker.bindPopup(
        `<div style="min-width:150px;font-size:12px;">
          <strong>${parlor.name}</strong><br/>
          <span style="color:#6b7280;">${parlor.address}</span><br/>
          <span style="color:#374151;font-weight:600;">${distText} away</span>
          ${loggedBadge}
        </div>`
      )

      marker.on('click', () => {
        setSelectedId(parlor.id)
      })
    }
  }, [center, parlors, placeLabel])

  async function handleSearchLocation(e) {
    e.preventDefault()
    const q = searchInput.trim()
    if (!q) return

    geocodeAbortRef.current?.abort()
    const controller = new AbortController()
    geocodeAbortRef.current = controller

    setLoadingPlace(true)
    setErrorMsg('')

    try {
      const cacheKey = q.toLowerCase()
      let results = geocodeCache.get(cacheKey)

      if (!results) {
        const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`
        const res = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        results = await res.json()
        if (!controller.signal.aborted && Array.isArray(results)) {
          geocodeCache.set(cacheKey, results)
        }
      }

      if (controller.signal.aborted) return

      if (!Array.isArray(results) || results.length === 0) {
        setErrorMsg(`No location found for "${q}". Try a city, ZIP code, or neighborhood.`)
        return
      }

      const top = results[0]
      const nextLat = parseFloat(top.lat)
      const nextLon = parseFloat(top.lon)
      const shortName = top.display_name.split(',').slice(0, 2).join(', ')

      setCenter([nextLat, nextLon])
      setPlaceLabel(shortName)
      setSelectedId(null)
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) return
      setErrorMsg('Location search failed. Please check your connection and try again.')
    } finally {
      if (!controller.signal.aborted) setLoadingPlace(false)
    }
  }

  function handleUseMyLocation() {
    if (!navigator.geolocation) {
      setErrorMsg('Geolocation is not supported by this browser.')
      return
    }

    setLoadingPlace(true)
    setErrorMsg('')

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCenter([pos.coords.latitude, pos.coords.longitude])
        setPlaceLabel('Current Location')
        setSelectedId(null)
        setLoadingPlace(false)
      },
      () => {
        setLoadingPlace(false)
        setErrorMsg('Location permission denied. Search a city or address instead.')
      },
      { enableHighAccuracy: true, timeout: 8000 }
    )
  }

  function focusParlor(parlor) {
    setSelectedId(parlor.id)
    if (
      mapInstanceRef.current &&
      typeof parlor.lat === 'number' &&
      typeof parlor.lon === 'number'
    ) {
      mapInstanceRef.current.setView([parlor.lat, parlor.lon], 16)
    }
  }

  return (
    <div className="space-y-4">
      {/* Location Search & Controls */}
      <section className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs space-y-3">
        <form onSubmit={handleSearchLocation} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search city, neighborhood, or address..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="w-full pl-8 pr-7 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-pink-400"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="submit"
            disabled={loadingPlace}
            className="px-3.5 py-2 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-xs font-bold transition disabled:opacity-50 shrink-0"
          >
            {loadingPlace ? 'Finding...' : 'Go'}
          </button>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={handleUseMyLocation}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-pink-50 text-pink-700 border border-pink-200 font-bold text-[11px] hover:bg-pink-100 transition"
          >
            <LocateFixed className="w-3.5 h-3.5" />
            <span>Use My Location</span>
          </button>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-gray-500 font-semibold">Radius:</span>
            {[
              { label: '1 mi', meters: 1600 },
              { label: '2 mi', meters: 3200 },
              { label: '5 mi', meters: 8000 },
            ].map((opt) => (
              <button
                key={opt.meters}
                type="button"
                onClick={() => setRadiusMeters(opt.meters)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                  radiusMeters === opt.meters
                    ? 'bg-pink-500 text-white border-pink-500'
                    : 'bg-white text-gray-600 border-gray-200 hover:bg-pink-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-gray-500 pt-0.5 border-t border-pink-50">
          <span className="inline-flex items-center gap-1 font-semibold text-gray-700 truncate">
            <MapPin className="w-3.5 h-3.5 text-pink-500 shrink-0" />
            <span className="truncate">{placeLabel}</span>
          </span>
          <span className="shrink-0 font-semibold text-pink-600">
            {loadingParlors ? 'Searching...' : `${parlors.length} spots found`}
          </span>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Interactive Leaflet Map */}
      <section className="bg-white rounded-2xl border border-pink-100 overflow-hidden shadow-xs">
        <div ref={mapContainerRef} className="w-full h-72 sm:h-80 z-0" />
      </section>

      {/* Parlor Results List */}
      <section className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs space-y-2.5">
        <h3 className="text-xs font-extrabold uppercase tracking-wide text-gray-500 flex items-center gap-1.5">
          <Store className="w-3.5 h-3.5 text-pink-500" />
          <span>Nearby Ice Cream &amp; Gelato</span>
        </h3>

        {loadingParlors && parlors.length === 0 ? (
          <p className="text-xs text-gray-400 py-4 text-center">
            Scanning OpenStreetMap parlors nearby...
          </p>
        ) : parlors.length === 0 ? (
          <p className="text-xs text-gray-400 py-4 text-center">
            No tagged ice cream parlors found in this radius. Try expanding to 5 mi or searching another area.
          </p>
        ) : (
          <div className="space-y-2">
            {parlors.map((parlor) => {
              const isSelected = selectedId === parlor.id
              const hasCoords = typeof parlor.lat === 'number' && typeof parlor.lon === 'number'
              const mapsUrl = hasCoords
                ? `https://www.openstreetmap.org/?mlat=${parlor.lat}&mlon=${parlor.lon}#map=17/${parlor.lat}/${parlor.lon}`
                : null

              return (
                <div
                  key={parlor.id}
                  onClick={() => focusParlor(parlor)}
                  className={`rounded-xl border p-3 transition flex items-start justify-between gap-3 ${
                    hasCoords ? 'cursor-pointer' : ''
                  } ${
                    isSelected
                      ? 'bg-pink-50/70 border-pink-300'
                      : 'bg-pink-50/20 border-pink-100/80 hover:bg-pink-50/40'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-xs font-extrabold text-gray-900 truncate">
                        {parlor.name}
                      </p>
                      {parlor.source === 'both' && (
                        <span className="px-1.5 py-0.5 rounded-full bg-pink-100 text-pink-700 text-[10px] font-bold">
                          Logged in Scoop&apos;d!
                        </span>
                      )}
                      {parlor.source === 'scoopd' && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                          Scoop&apos;d! Member Spot
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500 truncate">{parlor.address}</p>
                    <p className="text-[11px] font-semibold text-pink-600">
                      {parlor.distanceMeters != null
                        ? `${formatDistance(parlor.distanceMeters)} away`
                        : "Saved in Scoop'd!"}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {mapsUrl && (
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        title="Open in OpenStreetMap"
                        className="p-2 rounded-lg bg-white border border-gray-200 text-gray-600 hover:text-pink-600 hover:border-pink-200 transition"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                      </a>
                    )}
                    {onSelectParlor && (
                      <button
                        type="button"
                        onClick={() => onSelectParlor(parlor)}
                        className="px-2.5 py-1.5 rounded-lg bg-pink-500 hover:bg-pink-600 text-white text-[11px] font-bold transition"
                      >
                        Log Scoop
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}