import { useCallback, useEffect, useRef, useState } from 'react'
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

/** Where a shop is, on the Info tab of its page: the address, a map, and map links. */
export default function ShopLocation({ shop, average }) {
  const mapContainerRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const pinLayerRef = useRef(null)
  const [locatingUser, setLocatingUser] = useState(false)
  const [mapNotice, setMapNotice] = useState('')

  const address = formatStoreAddress(shop)
  const hasCoords = hasValidCoords(shop.lat, shop.lng)
  const resetMapView = useCallback(() => {
    const map = mapInstanceRef.current
    if (!map) return
    if (hasCoords) {
      map.setView([shop.lat, shop.lng], 15, { animate: true })
    } else {
      map.setView([25, 10], 2, { animate: true })
    }
  }, [hasCoords, shop.lat, shop.lng])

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
    if (!hasCoords) return

    const popupHtml = [
      `<div style="min-width:150px">`,
      `<strong>${escapeHtml(shop.name)}</strong>`,
      address
        ? `<div style="color:#6b7280;font-size:11px;margin-top:2px">${escapeHtml(address)}</div>`
        : '',
      average
        ? `<div style="margin-top:4px;font-weight:700;color:#db2777">${escapeHtml(average)} avg</div>`
        : '',
      `</div>`,
    ].join('')

    L.circleMarker([shop.lat, shop.lng], {
      radius: 9,
      color: '#9d174d',
      weight: 2.5,
      fillColor: '#ec4899',
      fillOpacity: 0.92,
    })
      .bindPopup(popupHtml)
      .addTo(pinLayer)
    map.setView([shop.lat, shop.lng], 15)
  }, [hasCoords, shop.lat, shop.lng, shop.name, address, average])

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
          Location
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
            <span>Center</span>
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

      {!hasCoords && (
        <p className="text-[13px] text-muted text-center">
          No map coordinates available for this shop yet.
        </p>
      )}
    </div>
  )
}
