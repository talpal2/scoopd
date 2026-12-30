import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MAP_CREDITS } from '../constants/mapCredits'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAll'
import { getCheckInFlavorEntries, sortFlavorsByRating } from '../lib/flavorBreakdown'
import { geocodeLocationQuery } from '../lib/parlorSearch'
import {
  formatStoreAddress,
  HOMEMADE_MAKER_NAME,
  isCheckInAtHome,
  SCOOPD_AT_HOME_LABEL,
} from '../lib/checkInPlace'
import { RatingScoop } from './FlavorDisplay'
import { ReportShopLink } from './ReportModal'
import ShopMapLinks from './ShopMapLinks'
import { ShopBookmark } from './WantToScoopBookmark'
import {
  X,
  MapPin,
  Plus,
  Loader2,
  Navigation,
  RotateCcw,
  Home,
  ChevronDown,
  ChevronRight,
  ChevronUp,
} from 'lucide-react'
import { rememberMyLocation } from '../lib/myLocation'
import { leaveSmoothly } from '../lib/leaveSmoothly'

const SHOP_CHECK_IN_SELECT = `
  *,
  profiles (username, display_name, avatar_url),
  flavors!inner (
    id,
    name,
    base_style,
    maker_id,
    makers (id, parent_maker_id, name, address, type, city, country, lat, lng)
  )
`

function fetchShopCheckIns(makerIds) {
  return fetchAllRows(() =>
    supabase
      .from('check_ins')
      .select(SHOP_CHECK_IN_SELECT)
      .in('flavors.maker_id', makerIds)
      .order('created_at', { ascending: false })
      .order('id')
  )
}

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
  onOpenCheckIn,
  refreshKey = 0,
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
    name: makerFromProp?.name || 'Ice Cream Shop',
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
  const [rollupAllLocations, setRollupAllLocations] = useState(false)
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
          name: makerFromProp?.name || 'Ice Cream Shop',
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

          const { data: rows, error: rowsError } = await fetchShopCheckIns(groupIds)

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

          // Everything but the map pin is ready. Finding an address can be slow, so don't wait for it.
          if (active) {
            setMakerDetails({ ...latestMaker })
            setLoading(false)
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
          setErrorMsg(err.message || 'Could not load this shop.')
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

  // After a scoop opened from here is edited, deleted or reacted to, load only the scoops
  // again, so the page keeps its place and the map stays put
  const shownRefreshKeyRef = useRef(refreshKey)
  useEffect(() => {
    if (shownRefreshKeyRef.current === refreshKey) return
    shownRefreshKeyRef.current = refreshKey
    const makerIds =
      relatedMakers.length > 0
        ? relatedMakers.map((m) => m.id)
        : [makerDetails.id].filter(Boolean)
    if (makerIds.length === 0) return
    void fetchShopCheckIns(makerIds).then(({ data, error }) => {
      if (!error && Array.isArray(data)) setAllGroupCheckIns(data)
    })
  }, [refreshKey, relatedMakers, makerDetails.id])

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
            ? `<div style="margin-top:4px;font-weight:700;color:#db2777">${escapeHtml(overallParlorAvg)} avg</div>`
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
    : isPackagedBrand
      ? 'Brand'
      : 'Shop'

  const subtitleText = isHomemadeMaker
    ? 'Homemade ice cream logged by scoopers'
    : isPackagedBrand
      ? 'Enjoyed at home or from the freezer'
      : openedFromAtHomeCheckIn
        ? `Logged under ${SCOOPD_AT_HOME_LABEL}`
        : formattedAddress || 'No street address on file yet'

  function handleRowClick(e, row) {
    if (e.target.closest('button, a')) return
    onOpenCheckIn?.(row)
  }

  const displayedRows = showAllCheckIns ? visibleCheckIns : visibleCheckIns.slice(0, 5)
  const branchLocations = relatedMakers.filter((m) => m.address || m.city)

  return (
    <div
      onClick={onClose}
      ref={leaveSmoothly}
      className="dialog-backdrop card-space fixed inset-0 z-[1200] isolate bg-black/45 flex items-center justify-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        // A shop with a map fills about this much, so the card opens at its full size
        // instead of jumping taller when the scoops arrive
        className={`relative z-10 bg-white w-full max-w-xl max-h-full flex flex-col overflow-hidden rounded-3xl shadow-xl ${
          shouldShowMap ? 'min-h-[min(100%,52rem)]' : ''
        }`}
      >
        {/* Stays in the corner while the page scrolls, since little room is left around the card to tap */}
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute right-3 top-3.5 z-10 rounded-full bg-white/90 p-1.5 text-muted transition hover:bg-cream hover:text-ink"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="min-h-0 overflow-y-auto overscroll-contain p-5 space-y-4">
          <div className="min-w-0 pr-9">
            <p className="text-[13px] text-muted">{typeBadge}</p>
            <h2 className="text-xl font-bold leading-tight text-ink break-words">
              {makerDetails.name}
            </h2>
            <p className="mt-1 flex items-start gap-1.5 text-sm text-muted">
              {shouldShowMap ? (
                <MapPin className="mt-0.5 w-4 h-4 shrink-0" />
              ) : (
                <Home className="mt-0.5 w-4 h-4 shrink-0" />
              )}
              <span>{subtitleText}</span>
            </p>
            {overallParlorAvg && (
              <p className="mt-2 flex items-center gap-1.5 text-sm text-muted">
                <RatingScoop rating={Number(overallParlorAvg)} className="w-5 h-5" />
                <span className="text-lg font-bold tabular-nums text-ink">{overallParlorAvg}</span>
                avg · {parlorCheckIns.length}{' '}
                {parlorCheckIns.length === 1 ? 'scoop' : 'scoops'}
              </p>
            )}

            {hasMultipleLocations && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={!rollupAllLocations}
                  onClick={() => setRollupAllLocations(false)}
                  className={`chip ${!rollupAllLocations ? 'chip-on' : ''}`}
                >
                  This location
                </button>
                <button
                  type="button"
                  aria-pressed={rollupAllLocations}
                  onClick={() => setRollupAllLocations(true)}
                  className={`chip ${rollupAllLocations ? 'chip-on' : ''}`}
                >
                  All locations ({allGroupCheckIns.length})
                </button>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="notice-error">
              {errorMsg}
            </div>
          )}

          {shouldShowMap && (
            <div className="space-y-2">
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
                <ShopMapLinks shop={{ ...makerDetails, street: makerDetails.address }} />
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

              {!loading && branchPins.length === 0 && !hasCoords && (
                <p className="text-[13px] text-muted text-center">
                  No map coordinates available for this maker yet.
                </p>
              )}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-base font-bold text-ink">
                Flavors <span className="font-normal text-muted">{aggregatedFlavors.length}</span>
              </h3>
              <div className="flex items-center gap-4 text-sm">
                {[
                  { id: 'top', label: 'Top rated' },
                  { id: 'popular', label: 'Most logged' },
                  { id: 'recent', label: 'Recent' },
                ].map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={sortFlavorsBy === option.id}
                    onClick={() => setSortFlavorsBy(option.id)}
                    className={`py-1 transition ${
                      sortFlavorsBy === option.id ? 'font-semibold text-ink' : 'text-muted hover:text-ink'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="py-5 flex items-center justify-center gap-2 text-sm text-muted">
                <Loader2 className="w-4 h-4 animate-spin text-pink-500" />
                <span>Loading flavors logged...</span>
              </div>
            ) : aggregatedFlavors.length === 0 ? (
              <div className="rounded-2xl bg-cream p-4 text-center text-sm text-muted">
                No flavors logged here yet. Be the first!
              </div>
            ) : (
              <div className="space-y-1.5">
                <p className="flex items-center justify-between gap-3 text-[13px] text-muted">
                  {selectedFlavorKey === 'all' ? (
                    'Tap a flavor to see only its scoops'
                  ) : (
                    <>
                      <span>Showing scoops of one flavor</span>
                      <button
                        type="button"
                        onClick={() => setSelectedFlavorKey('all')}
                        className="btn-text text-[13px]"
                      >
                        Show all
                      </button>
                    </>
                  )}
                </p>

                <div className="max-h-64 overflow-y-auto divide-y divide-line">
                  {aggregatedFlavors.map((flavor) => {
                    const isSelected = selectedFlavorKey === flavor.key
                    return (
                      <button
                        key={flavor.key}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() =>
                          setSelectedFlavorKey((prev) => (prev === flavor.key ? 'all' : flavor.key))
                        }
                        className={`flex w-full items-start justify-between gap-3 py-2.5 text-left transition ${
                          isSelected ? '-mx-2 w-[calc(100%+1rem)] rounded-xl bg-blush px-2' : ''
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block text-[15px] font-semibold leading-snug text-ink">
                            {flavor.name}
                          </span>
                          <span className="block text-[13px] text-muted">
                            {[
                              flavor.isCombo && 'Combo',
                              flavor.baseStyle,
                              `${flavor.count} ${flavor.count === 1 ? 'scoop' : 'scoops'}`,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-bold tabular-nums text-ink">
                          <RatingScoop rating={flavor.avgRating} />
                          {formatRatingValue(flavor.avgRating)}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>

          {!loading && visibleCheckIns.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <h4 className="text-base font-bold text-ink">
                  Recent scoops{' '}
                  <span className="font-normal text-muted">{visibleCheckIns.length}</span>
                </h4>
                {visibleCheckIns.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllCheckIns((prev) => !prev)}
                    className="btn-text"
                  >
                    {showAllCheckIns ? (
                      <>
                        <span>Show fewer</span>
                        <ChevronUp className="w-4 h-4" />
                      </>
                    ) : (
                      <>
                        <span>Show all ({visibleCheckIns.length})</span>
                        <ChevronDown className="w-4 h-4" />
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="divide-y divide-line">
                {displayedRows.map((row) => {
                  const entries = getCheckInFlavorEntries(row)
                  const isIndividual =
                    row?.flavor_breakdown?.mode === 'individual' && entries.length > 1
                  const labelText = isIndividual
                    ? sortFlavorsByRating(entries)
                        .map((e) => `${e.name} (${Number(e.rating).toFixed(1)})`)
                        .join(', ')
                    : row?.flavors?.name || entries[0]?.name || 'Scoop'
                  const rowRating = getRowRatingValue(row)
                  const rowAtHome = isCheckInAtHome(row)
                  const formattedRowDate = formatCheckInDate(row.created_at)
                  const personName =
                    row.profiles?.display_name?.trim() ||
                    `@${row.profiles?.username || 'scooper'}`
                  const rowMaker = row?.flavors?.makers
                  const rowLocationLabel =
                    hasMultipleLocations && rowMaker?.address
                      ? rowMaker.address
                      : ''

                  return (
                    <div
                      key={row.id}
                      onClick={(e) => handleRowClick(e, row)}
                      className="cursor-pointer space-y-0.5 py-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="min-w-0 text-[15px] leading-snug text-ink">
                          <button
                            type="button"
                            onClick={() => {
                              if (onSelectUser && row.user_id) {
                                onClose()
                                onSelectUser(row.user_id)
                              }
                            }}
                            className="text-left font-semibold hover:text-berry"
                          >
                            {personName}
                          </button>{' '}
                          <span className="text-muted">had</span> {labelText}
                        </p>
                        <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-bold tabular-nums text-ink">
                          <RatingScoop rating={rowRating} />
                          {formatRatingValue(rowRating)}
                          {isIndividual && (
                            <span className="text-[13px] font-normal text-muted">avg</span>
                          )}
                          <button
                            type="button"
                            aria-label={`Open ${personName}'s scoop`}
                            onClick={() => onOpenCheckIn?.(row)}
                            className="-my-1.5 -mr-2 rounded-full p-1.5 text-muted transition hover:bg-cream hover:text-ink"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </span>
                      </div>
                      {row.comment && <p className="text-sm text-ink">{row.comment}</p>}
                      <p className="text-[13px] text-muted">
                        {[
                          formattedRowDate,
                          rowLocationLabel,
                          rowAtHome && (row.location_label || SCOOPD_AT_HOME_LABEL),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          <div className="space-y-2 pt-1">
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
                className="btn-primary w-full h-12 text-base"
              >
                <Plus className="w-5 h-5" />
                <span>Log a scoop here</span>
              </button>
            )}
            {!isHomemadeMaker && <ShopBookmark shop={makerDetails} />}
            {shouldShowMap && (
              <div className="text-center">
                <ReportShopLink shop={makerDetails} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
