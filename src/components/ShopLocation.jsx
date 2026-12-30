import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Loader2, MapPin, Navigation, RotateCcw } from 'lucide-react'
import { MAP_CREDITS } from '../constants/mapCredits'
import { formatStoreAddress } from '../lib/checkInPlace'
import { hasValidCoords } from '../lib/geoDistance'
import { rememberMyLocation } from '../lib/myLocation'
import ShopMapLinks from './ShopMapLinks'

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** Where a shop is, on the Info tab of its page: the address, a map with every branch, and map links. */
export default function ShopLocation({ shop, relatedMakers, average }) {
  const mapContainerRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const pinLayerRef = useRef(null)
  const [locatingUser, setLocatingUser] = useState(false)
  const [mapNotice, setMapNotice] = useState('')

  const address = formatStoreAddress(shop)
  const hasCoords = hasValidCoords(shop.lat, shop.lng)
  const branchLocations = relatedMakers.filter((m) => m.address || m.city)

  const branchPins = useMemo(() => {
    const pins = []
    const seen = new Set()

    for (const m of relatedMakers) {
      if (m.type === 'packaged_brand') continue
      if (hasValidCoords(m.lat, m.lng)) {
        const key = `${Number(m.lat).toFixed(5)},${Number(m.lng).toFixed(5)}`
        if (!seen.has(key)) {
          seen.add(key)
          pins.push(m)
        }
      }
    }

    if (pins.length === 0 && hasCoords) {
      pins.push(shop)
    }
    return pins
  }, [relatedMakers, hasCoords, shop])

  const resetMapView = useCallback(() => {
    const map = mapInstanceRef.current
    if (!map) return
    if (branchPins.length > 1) {
      const bounds = L.latLngBounds(branchPins.map((p) => [p.lat, p.lng]))
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 })
    } else if (branchPins.length === 1) {
      map.setView([branchPins[0].lat, branchPins[0].lng], 15, { animate: true })
    } else if (hasCoords) {
      map.setView([shop.lat, shop.lng], 15, { animate: true })
    } else {
      map.setView([25, 10], 2, { animate: true })
    }
  }, [branchPins, hasCoords, shop.lat, shop.lng])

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
        setLocatingUser(false)
        rememberMyLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        map.setView([pos.coords.latitude, pos.coords.longitude], 13, { animate: true })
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

    const map = L.map(mapContainerRef.current, {
      center: hasCoords ? [shop.lat, shop.lng] : [25, 10],
      zoom: hasCoords ? 15 : 2,
      minZoom: 2,
      worldCopyJump: true,
    })

    const cartoApiKey = (import.meta.env.VITE_CARTO_API_KEY || '').trim()
    const cartoTileUrl = cartoApiKey
      ? `https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoApiKey)}`
      : 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png'

    map.attributionControl.setPrefix(false)
    L.tileLayer(cartoTileUrl, {
      attribution: MAP_CREDITS,
      subdomains: 'abcd',
      maxZoom: 19,
    }).addTo(map)

    const pinLayer = L.layerGroup().addTo(map)
    mapInstanceRef.current = map
    pinLayerRef.current = pinLayer

    return () => {
      map.remove()
      mapInstanceRef.current = null
      pinLayerRef.current = null
    }
  }, [hasCoords, shop.lat, shop.lng])

  useEffect(() => {
    const map = mapInstanceRef.current
    const pinLayer = pinLayerRef.current
    if (!map || !pinLayer) return

    pinLayer.clearLayers()

    if (branchPins.length > 0) {
      branchPins.forEach((pin) => {
        const isCurrent = pin.id === shop.id
        const addr = formatStoreAddress(pin)
        const popupHtml = [
          `<div style="min-width:150px">`,
          `<strong>${escapeHtml(pin.name)}</strong>`,
          addr
            ? `<div style="color:#6b7280;font-size:11px;margin-top:2px">${escapeHtml(addr)}</div>`
            : '',
          average
            ? `<div style="margin-top:4px;font-weight:700;color:#db2777">${escapeHtml(average)} avg</div>`
            : '',
          `</div>`,
        ]
          .filter(Boolean)
          .join('')

        const marker = L.circleMarker([pin.lat, pin.lng], {
          radius: isCurrent ? 9 : 7,
          color: '#9d174d',
          weight: isCurrent ? 2.5 : 2,
          fillColor: isCurrent ? '#ec4899' : '#f472b6',
          fillOpacity: isCurrent ? 0.92 : 0.72,
        }).bindPopup(popupHtml)

        if (isCurrent) {
          marker.openPopup()
        }
        marker.addTo(pinLayer)
      })

      if (branchPins.length > 1) {
        map.fitBounds(
          L.latLngBounds(branchPins.map((p) => [p.lat, p.lng])),
          { padding: [28, 28], maxZoom: 15 }
        )
      } else {
        map.setView([branchPins[0].lat, branchPins[0].lng], 15)
      }
    }
  }, [branchPins, shop.id, average])

  return (
    <div className="space-y-3">
      {address && (
        <p className="flex items-start gap-1.5 text-[15px] text-ink">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
          <span>{address}</span>
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="text-base font-bold text-ink">
          Location{branchPins.length > 1 ? `s (${branchPins.length})` : ''}
        </span>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={handleGoToCurrentLocation}
            disabled={locatingUser}
            className="btn-text"
          >
            {locatingUser ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Navigation className="w-4 h-4" />
            )}
            <span>My location</span>
          </button>
          <button
            type="button"
            onClick={resetMapView}
            className="btn-text"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{branchPins.length > 1 ? 'Pins' : 'Pin'}</span>
          </button>
        </div>
      </div>

      {mapNotice && (
        <p className="notice">
          {mapNotice}
        </p>
      )}

      <div className="relative z-0 overflow-hidden rounded-2xl">
        <div ref={mapContainerRef} className="h-48 w-full" />
      </div>

      {hasCoords && (
        <ShopMapLinks shop={{ ...shop, street: shop.address }} />
      )}

      {branchLocations.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {branchLocations.map((loc) => (
            <span
              key={loc.id}
              className="rounded-full bg-cream px-3 py-1 text-[13px] text-ink"
            >
              {formatStoreAddress(loc) || loc.name}
            </span>
          ))}
        </div>
      )}

      {branchPins.length === 0 && !hasCoords && (
        <p className="text-[13px] text-muted text-center">
          No map coordinates available for this shop yet.
        </p>
      )}
    </div>
  )
}
