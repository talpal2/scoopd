import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { supabase } from '../lib/supabase'
import { getCheckInFlavorEntries } from '../lib/flavorBreakdown'
import { geocodeLocationQuery } from '../lib/parlorSearch'
import {
  formatStoreAddress,
  HOMEMADE_MAKER_NAME,
  isCheckInAtHome,
  SCOOPD_AT_HOME_LABEL,
} from './LogScoopModal'
import {
  X,
  MapPin,
  Plus,
  Loader2,
  Navigation,
  RotateCcw,
  Store,
  Package,
  ChefHat,
  Home,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function formatRatingValue(value) {
  const num = Number(value ?? 0)
  if (!Number.isFinite(num)) return '0.0'
  const roundedTwo = Math.round(num * 100) / 100
  const hasHundredths = Math.round(roundedTwo * 100) % 10 !== 0
  return hasHundredths ? roundedTwo.toFixed(2) : roundedTwo.toFixed(1)
}

function formatCheckInDate(value) {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function getRowRatingValue(row) {
  const entries = getCheckInFlavorEntries(row)
  const isIndividual =
    row?.flavor_breakdown?.mode === 'individual' && entries.length > 1
  if (isIndividual) {
    const sum = entries.reduce((acc, e) => acc + Number(e.rating ?? 0), 0)
    return sum / entries.length
  }
  return Number(row?.rating ?? 0)
}

function hasValidCoords(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  )
}

export default function ParlorDetailModal({
  checkIn,
  onClose,
  onSelectUser,
  onLogAtParlor,
}) {
  const makerFromProp = checkIn?.flavors?.makers || {}
  const openedFromAtHomeCheckIn = isCheckInAtHome(checkIn)
  const initialMakerId =
    checkIn?.flavors?.maker_id ||
    makerFromProp?.id ||
    checkIn?.flavor_breakdown?.items?.[0]?.maker_id ||
    null

  const initialCanShowMap =
    !openedFromAtHomeCheckIn &&
    makerFromProp?.type !== 'packaged_brand' &&
    String(makerFromProp?.name || '').trim().toLowerCase() !==
      HOMEMADE_MAKER_NAME.toLowerCase()

  const [makerDetails, setMakerDetails] = useState(() => ({
    id: initialMakerId,
    parent_maker_id: makerFromProp?.parent_maker_id || null,
    name: makerFromProp?.name || 'Ice Cream Parlor',
    type: makerFromProp?.type || 'parlor',
    address: makerFromProp?.address || '',
    city: makerFromProp?.city || '',
    country: makerFromProp?.country || '',
    lat:
      initialCanShowMap && hasValidCoords(makerFromProp?.lat, makerFromProp?.lng)
        ? makerFromProp.lat
        : initialCanShowMap && hasValidCoords(checkIn?.checkin_lat, checkIn?.checkin_lng)
          ? checkIn.checkin_lat
          : null,
    lng:
      initialCanShowMap && hasValidCoords(makerFromProp?.lat, makerFromProp?.lng)
        ? makerFromProp.lng
        : initialCanShowMap && hasValidCoords(checkIn?.checkin_lat, checkIn?.checkin_lng)
          ? checkIn.checkin_lng
          : null,
  }))

  const [relatedMakers, setRelatedMakers] = useState([])
  const [allGroupCheckIns, setAllGroupCheckIns] = useState([])
  const [rollupAllLocations, setRollupAllLocations] = useState(true)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [selectedFlavorKey, setSelectedFlavorKey] = useState('all')
  const [sortFlavorsBy, setSortFlavorsBy] = useState('top')
  const [showAllCheckIns, setShowAllCheckIns] = useState(false)

  const mapContainerRef = useRef(null)
  const mapInstanceRef = useRef(null)
  const pinLayerRef = useRef(null)
  const [locatingUser, setLocatingUser] = useState(false)
  const [mapNotice, setMapNotice] = useState('')

  useEffect(() => {
    let active = true

    async function loadParlorData() {
      setLoading(true)
      setErrorMsg('')
      setSelectedFlavorKey('all')

      try {
        let resolvedMakerId = initialMakerId

        if (!resolvedMakerId && checkIn?.flavor_id) {
          const { data: flavorRow } = await supabase
            .from('flavors')
            .select('maker_id')
            .eq('id', checkIn.flavor_id)
            .maybeSingle()
          if (flavorRow?.maker_id) {
            resolvedMakerId = flavorRow.maker_id
          }
        }

        let latestMaker = {
          id: resolvedMakerId,
          parent_maker_id: makerFromProp?.parent_maker_id || null,
          name: makerFromProp?.name || 'Ice Cream Parlor',
          type: makerFromProp?.type || 'parlor',
          address: makerFromProp?.address || '',
          city: makerFromProp?.city || '',
          country: makerFromProp?.country || '',
          lat:
            initialCanShowMap && hasValidCoords(makerFromProp?.lat, makerFromProp?.lng)
              ? makerFromProp.lat
              : null,
          lng:
            initialCanShowMap && hasValidCoords(makerFromProp?.lat, makerFromProp?.lng)
              ? makerFromProp.lng
              : null,
        }

        let groupMakers = []
        let groupIds = resolvedMakerId ? [resolvedMakerId] : []

        if (resolvedMakerId) {
          const { data: dbMaker } = await supabase
            .from('makers')
            .select('*')
            .eq('id', resolvedMakerId)
            .maybeSingle()

          if (dbMaker) {
            const dbIsHomemade =
              String(dbMaker.name || '').trim().toLowerCase() ===
              HOMEMADE_MAKER_NAME.toLowerCase()
            const dbIsBrandOnly = dbMaker.type === 'packaged_brand'
            latestMaker = {
              ...latestMaker,
              ...dbMaker,
              lat:
                !dbIsHomemade && !dbIsBrandOnly && hasValidCoords(dbMaker.lat, dbMaker.lng)
                  ? dbMaker.lat
                  : null,
              lng:
                !dbIsHomemade && !dbIsBrandOnly && hasValidCoords(dbMaker.lat, dbMaker.lng)
                  ? dbMaker.lng
                  : null,
            }
          }

          const rootId = latestMaker.parent_maker_id || latestMaker.id
          const { data: familyRows } = await supabase
            .from('makers')
            .select('*')
            .or(`id.eq.${rootId},parent_maker_id.eq.${rootId}`)

          if (Array.isArray(familyRows) && familyRows.length > 0) {
            groupMakers = familyRows
            groupIds = Array.from(new Set(familyRows.map((m) => m.id).filter(Boolean)))
          }

          const { data: rows, error: rowsError } = await supabase
            .from('check_ins')
            .select(`
              *,
              profiles (username, display_name, avatar_url),
              flavors!inner (
                id,
                name,
                base_style,
                maker_id,
                makers (id, parent_maker_id, name, address, type, city, country, lat, lng)
              )
            `)
            .in('flavors.maker_id', groupIds)
            .order('created_at', { ascending: false })

          if (rowsError) throw rowsError

          const list = Array.isArray(rows) ? rows : []
          if (active) {
            setAllGroupCheckIns(list)
            setRelatedMakers(groupMakers)
          }

          const isHomemade =
            String(latestMaker.name || '').trim().toLowerCase() ===
            HOMEMADE_MAKER_NAME.toLowerCase()
          const isBrandOnly = latestMaker.type === 'packaged_brand'

          if (!openedFromAtHomeCheckIn && !isHomemade && !isBrandOnly && !hasValidCoords(latestMaker.lat, latestMaker.lng)) {
            const nonHomeRowWithCoords = list.find(
              (r) => !isCheckInAtHome(r) && hasValidCoords(r.checkin_lat, r.checkin_lng)
            )
            if (nonHomeRowWithCoords) {
              latestMaker.lat = nonHomeRowWithCoords.checkin_lat
              latestMaker.lng = nonHomeRowWithCoords.checkin_lng
            }
          }

          const addressQuery = [latestMaker.address, latestMaker.city, latestMaker.country]
            .filter(Boolean)
            .join(', ')

          if (
            !openedFromAtHomeCheckIn &&
            !isHomemade &&
            !isBrandOnly &&
            !hasValidCoords(latestMaker.lat, latestMaker.lng) &&
            addressQuery
          ) {
            const results = await geocodeLocationQuery(addressQuery)
            const first = Array.isArray(results)
              ? results.find((r) => hasValidCoords(r.lat, r.lng))
              : null
            if (first) {
              latestMaker.lat = first.lat
              latestMaker.lng = first.lng
              if (resolvedMakerId) {
                await supabase
                  .from('makers')
                  .update({ lat: first.lat, lng: first.lng })
                  .eq('id', resolvedMakerId)
              }
            }
          }
        } else if (checkIn && active) {
          setAllGroupCheckIns([checkIn])
          setRelatedMakers([])
        }

        if (active) {
          setMakerDetails(latestMaker)
        }
      } catch (err) {
        if (active) {
          setErrorMsg(err.message || 'Could not load parlor details.')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    loadParlorData()
    return () => {
      active = false
    }
  }, [checkIn, initialMakerId, initialCanShowMap, openedFromAtHomeCheckIn])

  const hasMultipleLocations = relatedMakers.length > 1

  const parlorCheckIns = useMemo(() => {
    if (rollupAllLocations || !makerDetails.id || !hasMultipleLocations) {
      return allGroupCheckIns
    }
    return allGroupCheckIns.filter(
      (row) => (row?.flavors?.maker_id || row?.flavors?.makers?.id) === makerDetails.id
    )
  }, [allGroupCheckIns, rollupAllLocations, makerDetails.id, hasMultipleLocations])

  const aggregatedFlavors = useMemo(() => {
    const map = new Map()

    for (const row of parlorCheckIns) {
      const entries = getCheckInFlavorEntries(row)
      const isIndividual =
        row?.flavor_breakdown?.mode === 'individual' && entries.length > 1
      const isCombo =
        row?.flavor_breakdown?.mode === 'combo' ||
        (!row?.flavor_breakdown?.mode && Boolean(row?.flavors?.name?.includes(' + ')))

      const itemsToProcess = isIndividual
        ? entries.map((e) => ({
            name: e.name,
            baseStyle: e.baseStyle || row?.flavors?.base_style || '',
            rating: Number(e.rating ?? row?.rating ?? 0),
            isCombo: false,
          }))
        : [
            {
              name: row?.flavors?.name || entries[0]?.name || 'Scoop',
              baseStyle: row?.flavors?.base_style || entries[0]?.baseStyle || '',
              rating: Number(row?.rating ?? entries[0]?.rating ?? 0),
              isCombo,
            },
          ]

      for (const item of itemsToProcess) {
        const cleanName = String(item.name || '').trim()
        if (!cleanName) continue
        const key = cleanName.toLowerCase()
        const existing = map.get(key)
        const ts = row?.created_at ? new Date(row.created_at).getTime() : 0

        if (!existing) {
          map.set(key, {
            key,
            name: cleanName,
            baseStyle: item.baseStyle,
            isCombo: item.isCombo,
            totalRating: item.rating,
            count: 1,
            latestTs: ts,
          })
        } else {
          existing.totalRating += item.rating
          existing.count += 1
          if (!existing.baseStyle && item.baseStyle) {
            existing.baseStyle = item.baseStyle
          }
          if (ts > existing.latestTs) {
            existing.latestTs = ts
          }
        }
      }
    }

    const list = Array.from(map.values()).map((f) => ({
      ...f,
      avgRating: f.count > 0 ? f.totalRating / f.count : 0,
    }))

    list.sort((a, b) => {
      if (sortFlavorsBy === 'popular') {
        return b.count - a.count || b.avgRating - a.avgRating
      }
      if (sortFlavorsBy === 'recent') {
        return b.latestTs - a.latestTs
      }
      return b.avgRating - a.avgRating || b.count - a.count
    })

    return list
  }, [parlorCheckIns, sortFlavorsBy])

  const visibleCheckIns = useMemo(() => {
    if (selectedFlavorKey === 'all') return parlorCheckIns
    return parlorCheckIns.filter((row) => {
      const entries = getCheckInFlavorEntries(row)
      const names = entries.map((e) => String(e.name || '').trim().toLowerCase())
      if (row?.flavors?.name) {
        names.push(String(row.flavors.name).trim().toLowerCase())
      }
      return names.includes(selectedFlavorKey)
    })
  }, [parlorCheckIns, selectedFlavorKey])

  const overallParlorAvg = useMemo(() => {
    if (parlorCheckIns.length === 0) return null
    const sum = parlorCheckIns.reduce((acc, r) => acc + getRowRatingValue(r), 0)
    return formatRatingValue(sum / parlorCheckIns.length)
  }, [parlorCheckIns])

  const isHomemadeMaker =
    String(makerDetails.name || '').trim().toLowerCase() ===
    HOMEMADE_MAKER_NAME.toLowerCase()
  const isPackagedBrand = makerDetails.type === 'packaged_brand'
  const shouldShowMap =
    !openedFromAtHomeCheckIn && !isHomemadeMaker && !isPackagedBrand
  const formattedAddress = shouldShowMap ? formatStoreAddress(makerDetails) : ''
  const hasCoords = shouldShowMap && hasValidCoords(makerDetails.lat, makerDetails.lng)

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
      pins.push(makerDetails)
    }
    return pins
  }, [relatedMakers, hasCoords, makerDetails])

  const resetMapView = useCallback(() => {
    const map = mapInstanceRef.current
    if (!map) return
    if (branchPins.length > 1) {
      const bounds = L.latLngBounds(branchPins.map((p) => [p.lat, p.lng]))
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 })
    } else if (branchPins.length === 1) {
      map.setView([branchPins[0].lat, branchPins[0].lng], 15, { animate: true })
    } else if (hasCoords) {
      map.setView([makerDetails.lat, makerDetails.lng], 15, { animate: true })
    } else {
      map.setView([25, 10], 2, { animate: true })
    }
  }, [branchPins, hasCoords, makerDetails.lat, makerDetails.lng])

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
    if (!shouldShowMap || !mapContainerRef.current || mapInstanceRef.current) return

    const map = L.map(mapContainerRef.current, {
      center: hasCoords ? [makerDetails.lat, makerDetails.lng] : [25, 10],
      zoom: hasCoords ? 15 : 2,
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

    const pinLayer = L.layerGroup().addTo(map)
    mapInstanceRef.current = map
    pinLayerRef.current = pinLayer

    return () => {
      map.remove()
      mapInstanceRef.current = null
      pinLayerRef.current = null
    }
  }, [shouldShowMap, hasCoords, makerDetails.lat, makerDetails.lng])

  useEffect(() => {
    const map = mapInstanceRef.current
    const pinLayer = pinLayerRef.current
    if (!map || !pinLayer) return

    pinLayer.clearLayers()

    if (branchPins.length > 0) {
      branchPins.forEach((pin) => {
        const isCurrent = pin.id === makerDetails.id
        const addr = formatStoreAddress(pin)
        const popupHtml = [
          `<div style="min-width:150px">`,
          `<strong>${escapeHtml(pin.name)}</strong>`,
          addr
            ? `<div style="color:#6b7280;font-size:11px;margin-top:2px">${escapeHtml(addr)}</div>`
            : '',
          overallParlorAvg
            ? `<div style="margin-top:4px;font-weight:700;color:#db2777">${escapeHtml(overallParlorAvg)} / 5.0 avg 🍦</div>`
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
  }, [branchPins, makerDetails.id, overallParlorAvg])

  const typeBadge = isHomemadeMaker
    ? 'DIY Homemade'
    : makerDetails.type === 'parlor'
      ? 'Parlor'
      : makerDetails.type === 'packaged_brand'
        ? 'Packaged Brand'
        : 'Parlor & Brand'

  const subtitleText = isHomemadeMaker
    ? 'Homemade ice cream logged by scoopers'
    : isPackagedBrand
      ? 'Packaged brand • Enjoyed at home or from the freezer'
      : openedFromAtHomeCheckIn
        ? `Logged under ${SCOOPD_AT_HOME_LABEL}`
        : formattedAddress || 'No street address on file yet'

  const displayedRows = showAllCheckIns ? visibleCheckIns : visibleCheckIns.slice(0, 5)
  const branchLocations = relatedMakers.filter((m) => m.address || m.city)

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[1200] isolate bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 bg-white w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 shadow-xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-gray-100">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-bold text-pink-700">
                {isHomemadeMaker ? (
                  <ChefHat className="w-3 h-3" />
                ) : isPackagedBrand ? (
                  <Package className="w-3 h-3" />
                ) : (
                  <Store className="w-3 h-3" />
                )}{' '}
                {typeBadge}
              </span>
              {overallParlorAvg && (
                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-extrabold text-amber-900">
                  {overallParlorAvg} / 5.0 avg ({parlorCheckIns.length}{' '}
                  {parlorCheckIns.length === 1 ? 'check-in' : 'check-ins'})
                </span>
              )}
            </div>
            <h2 className="text-lg font-extrabold text-gray-900 mt-1 truncate">
              {makerDetails.name}
            </h2>
            <p className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
              {shouldShowMap ? (
                <MapPin className="w-3.5 h-3.5 text-pink-500 shrink-0" />
              ) : (
                <Home className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              )}
              <span className="truncate">{subtitleText}</span>
            </p>

            {hasMultipleLocations && (
              <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setRollupAllLocations(true)}
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition ${
                    rollupAllLocations
                      ? 'bg-pink-500 text-white border-pink-500'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  All Locations ({allGroupCheckIns.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRollupAllLocations(false)}
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition ${
                    !rollupAllLocations
                      ? 'bg-pink-500 text-white border-pink-500'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  This Location
                </button>
              </div>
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

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {shouldShowMap && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-gray-800">
                Location{branchPins.length > 1 ? `s (${branchPins.length})` : ''}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleGoToCurrentLocation}
                  disabled={locatingUser}
                  className="px-2 py-1 rounded-lg border border-pink-200 bg-pink-50 hover:bg-pink-100 text-pink-700 text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                >
                  {locatingUser ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Navigation className="w-3 h-3" />
                  )}
                  <span>My Location</span>
                </button>
                <button
                  type="button"
                  onClick={resetMapView}
                  className="px-2 py-1 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 text-[11px] font-bold flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{branchPins.length > 1 ? 'Pins' : 'Pin'}</span>
                </button>
              </div>
            </div>

            {mapNotice && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5">
                {mapNotice}
              </p>
            )}

            <div className="relative z-0 overflow-hidden rounded-2xl border border-pink-100">
              <div ref={mapContainerRef} className="h-48 w-full" />
            </div>

            {branchLocations.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {branchLocations.map((loc) => (
                  <span
                    key={loc.id}
                    className="px-2 py-0.5 rounded-full bg-gray-100 text-[10px] font-medium text-gray-700"
                  >
                    {formatStoreAddress(loc) || loc.name}
                  </span>
                ))}
              </div>
            )}

            {!loading && branchPins.length === 0 && !hasCoords && (
              <p className="text-[11px] text-gray-400 text-center">
                No map coordinates available for this maker yet.
              </p>
            )}
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h3 className="text-sm font-extrabold text-gray-900">
                Flavors Logged ({aggregatedFlavors.length})
              </h3>
              <p className="text-[11px] text-gray-500">
                Tap a flavor to filter check-ins for {makerDetails.name}
                {rollupAllLocations && hasMultipleLocations ? ' (all linked locations)' : ''}
              </p>
            </div>

            <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setSortFlavorsBy('top')}
                className={`px-2 py-1 rounded-lg transition ${
                  sortFlavorsBy === 'top' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500'
                }`}
              >
                Top Rated
              </button>
              <button
                type="button"
                onClick={() => setSortFlavorsBy('popular')}
                className={`px-2 py-1 rounded-lg transition ${
                  sortFlavorsBy === 'popular' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500'
                }`}
              >
                Most Logged
              </button>
              <button
                type="button"
                onClick={() => setSortFlavorsBy('recent')}
                className={`px-2 py-1 rounded-lg transition ${
                  sortFlavorsBy === 'recent' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500'
                }`}
              >
                Recent
              </button>
            </div>
          </div>

          {loading ? (
            <div className="py-5 flex items-center justify-center gap-2 text-xs text-gray-400">
              <Loader2 className="w-4 h-4 animate-spin text-pink-500" />
              <span>Loading flavors logged...</span>
            </div>
          ) : aggregatedFlavors.length === 0 ? (
            <div className="p-4 rounded-2xl bg-pink-50/40 border border-pink-100 text-center text-xs text-gray-500">
              No flavors logged here yet. Be the first!
            </div>
          ) : (
            <div className="space-y-1.5">
              {selectedFlavorKey !== 'all' && (
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-pink-50 border border-pink-200 text-xs">
                  <span className="font-semibold text-pink-800">
                    Filtering check-ins by selected flavor
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedFlavorKey('all')}
                    className="text-[11px] font-bold text-pink-600 hover:underline"
                  >
                    Show all flavors
                  </button>
                </div>
              )}

              <div className="max-h-52 overflow-y-auto space-y-1.5 pr-0.5">
                {aggregatedFlavors.map((flavor) => {
                  const isSelected = selectedFlavorKey === flavor.key
                  return (
                    <button
                      key={flavor.key}
                      type="button"
                      onClick={() =>
                        setSelectedFlavorKey((prev) => (prev === flavor.key ? 'all' : flavor.key))
                      }
                      className={`w-full text-left px-3 py-2 rounded-xl border transition flex items-center justify-between gap-2 ${
                        isSelected
                          ? 'bg-pink-50 border-pink-400 ring-1 ring-pink-400'
                          : 'bg-gray-50/60 border-gray-200/80 hover:bg-pink-50/40 hover:border-pink-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-extrabold text-gray-900 truncate">
                            {flavor.name}
                          </span>
                          {flavor.isCombo && (
                            <span className="px-1.5 py-0.5 rounded-full bg-white border border-pink-200 text-[10px] font-bold text-pink-700">
                              Combo
                            </span>
                          )}
                          {flavor.baseStyle && (
                            <span className="text-[10px] text-gray-500">• {flavor.baseStyle}</span>
                          )}
                        </div>
                        <p className="text-[11px] text-gray-500">
                          Logged {flavor.count} {flavor.count === 1 ? 'time' : 'times'}
                        </p>
                      </div>

                      <span className="px-2 py-1 rounded-lg bg-pink-100 text-pink-700 font-extrabold text-xs shrink-0">
                        {formatRatingValue(flavor.avgRating)} ★
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {!loading && visibleCheckIns.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-gray-100">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold text-gray-800">
                Recent Check-Ins ({visibleCheckIns.length})
              </h4>
              {visibleCheckIns.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllCheckIns((prev) => !prev)}
                  className="text-[11px] font-bold text-pink-600 hover:underline inline-flex items-center gap-0.5"
                >
                  {showAllCheckIns ? (
                    <>
                      <span>Show fewer</span>
                      <ChevronUp className="w-3 h-3" />
                    </>
                  ) : (
                    <>
                      <span>Show all ({visibleCheckIns.length})</span>
                      <ChevronDown className="w-3 h-3" />
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              {displayedRows.map((row) => {
                const entries = getCheckInFlavorEntries(row)
                const isIndividual =
                  row?.flavor_breakdown?.mode === 'individual' && entries.length > 1
                const labelText = isIndividual
                  ? entries
                      .map((e) => `${e.name} (${Number(e.rating).toFixed(1)}★)`)
                      .join(', ')
                  : row?.flavors?.name || entries[0]?.name || 'Scoop'
                const rowRating = getRowRatingValue(row)
                const rowAtHome = isCheckInAtHome(row)
                const formattedRowDate = formatCheckInDate(row.created_at)
                const rowMaker = row?.flavors?.makers
                const rowLocationLabel =
                  hasMultipleLocations && rowMaker?.address
                    ? rowMaker.address
                    : ''

                return (
                  <div
                    key={row.id}
                    className="rounded-xl bg-pink-50/30 border border-pink-100/80 px-3 py-2 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            if (onSelectUser && row.user_id) {
                              onClose()
                              onSelectUser(row.user_id)
                            }
                          }}
                          className="font-bold text-gray-800 hover:text-pink-600 hover:underline"
                        >
                          @{row.profiles?.username || 'scooper'}
                        </button>
                        <span className="text-gray-600">logged</span>
                        <strong className="text-gray-900">{labelText}</strong>
                        {rowLocationLabel && (
                          <span className="text-[10px] text-gray-500">
                            • {rowLocationLabel}
                          </span>
                        )}
                        {rowAtHome && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-bold text-[10px]">
                            <Home className="w-2.5 h-2.5 text-amber-700" />
                            <span>{row.location_label || SCOOPD_AT_HOME_LABEL}</span>
                          </span>
                        )}
                      </div>
                      <span className="font-extrabold text-pink-600 shrink-0">
                        {isIndividual
                          ? `Avg ${formatRatingValue(rowRating)}`
                          : formatRatingValue(rowRating)}{' '}
                        / 5.0
                      </span>
                    </div>

                    {row.comment && (
                      <p className="text-[11px] text-gray-700">{row.comment}</p>
                    )}

                    {formattedRowDate && (
                      <p className="text-[10px] text-gray-400">{formattedRowDate}</p>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-gray-100 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-50"
          >
            Close
          </button>
          {onLogAtParlor && (
            <button
              type="button"
              onClick={() => {
                const target = {
                  id: makerDetails.id,
                  name: makerDetails.name,
                  address: makerDetails.address,
                  city: makerDetails.city,
                  country: makerDetails.country,
                  lat: makerDetails.lat,
                  lng: makerDetails.lng,
                  type: makerDetails.type,
                  is_at_home: openedFromAtHomeCheckIn || isPackagedBrand,
                }
                onClose()
                onLogAtParlor(target)
              }}
              className="px-4 py-2 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-xs font-bold inline-flex items-center gap-1 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log a Scoop Here</span>
            </button>
          )}
        </div>
      </div>
    </div>
  )
}