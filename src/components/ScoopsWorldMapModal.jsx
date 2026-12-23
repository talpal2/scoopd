import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { getCheckInFlavorEntries, sortFlavorsByRating } from '../lib/flavorBreakdown'
import { geocodeLocationQuery } from '../lib/parlorSearch'
import { formatStoreAddress, isCheckInAtHome } from './LogScoopModal'
import { Globe, Loader2, Navigation, RotateCcw, X } from 'lucide-react'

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

function getCheckInSummaryTitle(item) {
  const entries = getCheckInFlavorEntries(item)
  if (item?.flavor_breakdown?.mode === 'individual' && entries.length > 1) {
    return entries.map((e) => e.name).join(' + ')
  }
  return item?.flavors?.name || entries[0]?.name || 'Scoop'
}

export default function ScoopsWorldMapModal({ title, scoops, countriesList, onClose }) {
  const mapContainerRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const markersLayerRef = useRef(null)
  const currentLocLayerRef = useRef(null)
  const topCountryBoundsRef = useRef([])
  const geocodedCountryCenterRef = useRef(null)
  const hasCenteredOnOpenRef = useRef(false)
  const lastCenteredCountryRef = useRef(null)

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

  const applyDefaultMapView = useCallback(() => {
    const map = mapInstanceRef.current
    if (!map || !map._container || !map._loaded) return

    try {
      map.stop()

      if (selectedCountry === 'all') {
        const countryCoords = topCountryBoundsRef.current
        if (countryCoords && countryCoords.length === 1) {
          map.setView(countryCoords[0], 6, { animate: false })
          return
        }
        if (countryCoords && countryCoords.length > 1) {
          map.fitBounds(L.latLngBounds(countryCoords), {
            padding: [36, 36],
            maxZoom: 8,
            animate: false,
          })
          return
        }
        if (geocodedCountryCenterRef.current) {
          map.setView(geocodedCountryCenterRef.current, 5, { animate: false })
          return
        }
      }

      const allPinnedLatLngs = pinnedScoops.map(({ coords }) => [coords.lat, coords.lng])
      if (allPinnedLatLngs.length === 1) {
        map.setView(allPinnedLatLngs[0], 9, { animate: false })
      } else if (allPinnedLatLngs.length > 1) {
        map.fitBounds(L.latLngBounds(allPinnedLatLngs), {
          padding: [36, 36],
          maxZoom: 12,
          animate: false,
        })
      } else {
        map.setView([25, 10], 2, { animate: false })
      }
    } catch {
      // Ignore camera adjustment if container is unmounting
    }
  }, [pinnedScoops, selectedCountry])

  const handleGoToCurrentLocation = useCallback(() => {
    const map = mapInstanceRef.current
    if (!map || !map._container || !map._loaded) return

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
        if (mapInstanceRef.current && mapInstanceRef.current._container) {
          mapInstanceRef.current.setView([latitude, longitude], 12, { animate: false })
        }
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
      map.stop()
      map.remove()
      mapInstanceRef.current = null
      markersLayerRef.current = null
      currentLocLayerRef.current = null
      hasCenteredOnOpenRef.current = false
      lastCenteredCountryRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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
      if (active && match && mapInstanceRef.current && mapInstanceRef.current._container) {
        geocodedCountryCenterRef.current = [match.lat, match.lng]
        if (selectedCountry === 'all' && !hasCenteredOnOpenRef.current) {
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
        ? sortFlavorsByRating(entries)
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

    const countryChanged = lastCenteredCountryRef.current !== selectedCountry
    if (!hasCenteredOnOpenRef.current || countryChanged) {
      hasCenteredOnOpenRef.current = true
      lastCenteredCountryRef.current = selectedCountry
      applyDefaultMapView()
    }
  }, [pinnedScoops, topCountryInfo, selectedCountry, applyDefaultMapView])

  return (
    <div className="fixed inset-0 z-[1200] isolate bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="relative z-10 bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 shadow-xl space-y-3.5">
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
              onClick={applyDefaultMapView}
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