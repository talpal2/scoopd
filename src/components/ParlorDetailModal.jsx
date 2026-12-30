import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAll'
import { getCheckInFlavorEntries, getFlavorSummary } from '../lib/flavorBreakdown'
import { hasValidCoords } from '../lib/geoDistance'
import { getSmallPhotoUrl } from '../lib/imageUtils'
import { geocodeLocationQuery } from '../lib/parlorSearch'
import {
  formatStoreAddress,
  HOMEMADE_MAKER_NAME,
  isCheckInAtHome,
  SCOOPD_AT_HOME_LABEL,
} from '../lib/checkInPlace'
import { RatingScoop } from './FlavorDisplay'
import { ReportShopLink } from './ReportModal'
import ShopLocation from './ShopLocation'
import ShopMapLinks from './ShopMapLinks'
import ShopPhotos from './ShopPhotos'
import VesselPicture from './VesselPicture'
import { ShopBookmark } from './WantToScoopBookmark'
import { ChevronRight, Home, Loader2, MapPin, Plus, X } from 'lucide-react'
import { leaveSmoothly } from '../lib/leaveSmoothly'

// How many scoops the Scoops tab lists before "Show all"
const SCOOPS_SHOWN = 10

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

/** One of the three numbers under a shop's name. */
function ShopStat({ label, children }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className="flex items-center justify-center gap-1.5 text-xl font-bold tabular-nums text-ink">
        {children}
      </dd>
    </div>
  )
}

export default function ParlorDetailModal({
  checkIn,
  currentUserId,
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
    // Saved shops have no state, so it's only known when the shop came from a search
    region: makerFromProp?.region || '',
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
  const [tab, setTab] = useState('flavors')
  const scrollerRef = useRef(null)
  const tabsRef = useRef(null)
  const panelRef = useRef(null)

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
          region: makerFromProp?.region || '',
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
        } else if (checkIn?.user_id && active) {
          // A scoop without a shop. A shop nobody has logged at has no scoops to show.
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

  // For the drawing when nobody has added a photo: always the best rated, however the list is sorted
  const bestFlavors = useMemo(
    () =>
      aggregatedFlavors
        .map((flavor) => ({ name: flavor.name, rating: flavor.avgRating }))
        .sort((a, b) => b.rating - a.rating),
    [aggregatedFlavors]
  )

  const myScoopCount = parlorCheckIns.filter((row) => row.user_id === currentUserId).length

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

  const cityName = String(makerDetails.city || '').trim()
  const subtitleText = isHomemadeMaker
    ? 'Homemade ice cream logged by scoopers'
    : isPackagedBrand
      ? 'Enjoyed at home or from the freezer'
      : openedFromAtHomeCheckIn
        ? `Logged under ${SCOOPD_AT_HOME_LABEL}`
        : cityName || formattedAddress || 'No street address on file yet'

  const tabs = [
    { id: 'flavors', label: 'Flavors' },
    { id: 'scoops', label: 'Scoops' },
    // Only a shop has a place to show, not a brand or homemade ice cream
    ...(shouldShowMap ? [{ id: 'info', label: 'Info' }] : []),
  ]

  function handleRowClick(e, row) {
    if (e.target.closest('button, a')) return
    onOpenCheckIn?.(row)
  }

  function openTab(id) {
    // Deep in a long list, the next tab starts at its top, just under the tabs
    const hidden =
      panelRef.current.getBoundingClientRect().top - tabsRef.current.getBoundingClientRect().bottom
    if (hidden < 0) scrollerRef.current.scrollTop += hidden
    setTab(id)
  }

  function showMap() {
    setTab('info')
    // Brings the tabs to the top, so the whole map shows
    const scroller = scrollerRef.current
    const distance =
      tabsRef.current.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    requestAnimationFrame(() => scroller.scrollBy({ top: distance, behavior: 'smooth' }))
  }

  function showScoopsOf(flavorKey) {
    setSelectedFlavorKey(flavorKey)
    setShowAllCheckIns(false)
    openTab('scoops')
  }

  const selectedFlavorName =
    selectedFlavorKey === 'all'
      ? ''
      : aggregatedFlavors.find((flavor) => flavor.key === selectedFlavorKey)?.name ||
        'One flavor'
  const displayedRows = showAllCheckIns
    ? visibleCheckIns
    : visibleCheckIns.slice(0, SCOOPS_SHOWN)

  return (
    <div
      onClick={onClose}
      ref={leaveSmoothly}
      className="dialog-backdrop card-space fixed inset-0 z-[1200] isolate bg-black/45 flex items-center justify-center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        // One size for every shop and tab, so the card doesn't jump when the scoops arrive
        // or when you switch tabs
        className="relative z-10 flex h-[min(100%,52rem)] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white shadow-xl"
      >
        {/* Stays in the corner while the page scrolls, since little room is left around the card to tap */}
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
          className="absolute right-3 top-3 z-20 rounded-full bg-white/95 p-2 text-ink shadow-sm transition hover:bg-cream"
        >
          <X className="w-5 h-5" />
        </button>

        <div ref={scrollerRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <ShopPhotos
            // Starts again at the first photo when the scoops shown change
            key={rollupAllLocations ? 'all' : 'one'}
            scoops={parlorCheckIns}
            bestFlavors={bestFlavors}
            loading={loading}
            onOpenScoop={onOpenCheckIn}
          />

          <div className="space-y-4 px-5 pb-2 pt-5">
            <div>
              <h2 className="text-[23px] font-bold leading-tight text-ink break-words">
                {makerDetails.name}
              </h2>
              {shouldShowMap ? (
                <button
                  type="button"
                  aria-label={`${subtitleText}, show on the map`}
                  onClick={showMap}
                  className="-mb-1 flex items-start gap-1.5 py-1.5 text-left text-sm font-semibold text-berry hover:text-pink-800"
                >
                  <MapPin className="mt-0.5 w-4 h-4 shrink-0" />
                  <span>{subtitleText}</span>
                </button>
              ) : (
                <p className="mt-1 flex items-start gap-1.5 text-sm text-muted">
                  <Home className="mt-0.5 w-4 h-4 shrink-0" />
                  <span>{subtitleText}</span>
                </p>
              )}
            </div>

            {hasMultipleLocations && (
              <div className="flex flex-wrap items-center gap-2">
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

            {errorMsg && <div className="notice-error">{errorMsg}</div>}

            <dl className="grid grid-cols-3 divide-x divide-line text-center">
              <ShopStat label="average">
                {overallParlorAvg && !loading ? (
                  <>
                    <RatingScoop rating={Number(overallParlorAvg)} className="w-5 h-5" />
                    {overallParlorAvg}
                  </>
                ) : (
                  '–'
                )}
              </ShopStat>
              <ShopStat label={parlorCheckIns.length === 1 && !loading ? 'scoop' : 'scoops'}>
                {loading ? '–' : parlorCheckIns.length}
              </ShopStat>
              <ShopStat label="by you">{loading ? '–' : myScoopCount}</ShopStat>
            </dl>

            {!isHomemadeMaker && (
              <div className="flex gap-2">
                {hasCoords && (
                  <div className="flex-1">
                    <ShopMapLinks
                      shop={{ ...makerDetails, street: makerDetails.address }}
                      directionsOnly
                    />
                  </div>
                )}
                <div className="flex-1">
                  <ShopBookmark shop={makerDetails} />
                </div>
              </div>
            )}
          </div>

          {/* Stays at the top while a long list scrolls */}
          <div
            ref={tabsRef}
            role="tablist"
            aria-label="About this shop"
            className="sticky top-0 z-10 flex gap-6 border-b border-line bg-white px-5"
          >
            {tabs.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`shop-tab-${id}`}
                aria-selected={tab === id}
                aria-controls="shop-tab-panel"
                onClick={() => openTab(id)}
                className={`-mb-px border-b-2 py-3 text-[15px] transition ${
                  tab === id
                    ? 'border-pink-600 font-semibold text-ink'
                    : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div
            key={tab}
            ref={panelRef}
            role="tabpanel"
            id="shop-tab-panel"
            aria-labelledby={`shop-tab-${tab}`}
            className="screen-in min-h-72 px-5 pb-5 pt-3"
          >
            {tab === 'info' ? (
              <div className="space-y-4 pt-1">
                <ShopLocation
                  shop={makerDetails}
                  relatedMakers={relatedMakers}
                  average={overallParlorAvg}
                />
                <div className="text-center">
                  <ReportShopLink shop={makerDetails} />
                </div>
              </div>
            ) : loading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-sm text-muted">
                <Loader2 className="w-4 h-4 animate-spin text-pink-500" />
                <span>Loading scoops...</span>
              </div>
            ) : tab === 'flavors' ? (
              aggregatedFlavors.length === 0 ? (
                <div className="mt-1 rounded-2xl bg-cream p-4 text-center text-sm text-muted">
                  No flavors logged here yet. Be the first!
                </div>
              ) : (
                <>
                  {aggregatedFlavors.length > 1 && (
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
                            sortFlavorsBy === option.id
                              ? 'font-semibold text-ink'
                              : 'text-muted hover:text-ink'
                          }`}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="divide-y divide-line">
                    {aggregatedFlavors.map((flavor) => (
                      <button
                        key={flavor.key}
                        type="button"
                        onClick={() => showScoopsOf(flavor.key)}
                        className="flex w-full items-center justify-between gap-3 py-2.5 text-left"
                      >
                        <span className="min-w-0">
                          <span className="block text-[15px] font-semibold leading-snug text-ink break-words">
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
                          <ChevronRight className="-mr-1 w-4 h-4 text-muted" />
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )
            ) : (
              <>
                {selectedFlavorKey !== 'all' && (
                  <div className="flex items-center justify-between gap-3 pb-1 pt-1 text-sm">
                    <span className="min-w-0 text-muted">
                      Only <span className="font-semibold text-ink">{selectedFlavorName}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedFlavorKey('all')}
                      className="btn-text shrink-0"
                    >
                      Show all scoops
                    </button>
                  </div>
                )}
                {visibleCheckIns.length === 0 && (
                  <div className="mt-1 rounded-2xl bg-cream p-4 text-center text-sm text-muted">
                    No scoops logged here yet. Be the first!
                  </div>
                )}
                <div className="divide-y divide-line">
                  {displayedRows.map((row) => {
                    const { flavors, ratedSeparately, title } = getFlavorSummary(row)
                    const labelText = ratedSeparately
                      ? flavors.map((f) => `${f.name} (${Number(f.rating).toFixed(1)})`).join(', ')
                      : title
                    const rowRating = getRowRatingValue(row)
                    const personName =
                      row.profiles?.display_name?.trim() ||
                      `@${row.profiles?.username || 'scooper'}`
                    const rowMaker = row?.flavors?.makers
                    const details = [
                      formatCheckInDate(row.created_at),
                      hasMultipleLocations && rowMaker?.address,
                      isCheckInAtHome(row) && (row.location_label || SCOOPD_AT_HOME_LABEL),
                    ].filter(Boolean)

                    return (
                      <div
                        key={row.id}
                        onClick={(e) => handleRowClick(e, row)}
                        className="flex cursor-pointer items-start gap-3 py-3"
                      >
                        {row.photo_url ? (
                          <img
                            src={getSmallPhotoUrl(row.photo_url)}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="h-14 w-14 shrink-0 rounded-xl object-cover"
                          />
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-orange-100">
                            <VesselPicture
                              vessel={row.vessel}
                              flavors={flavors}
                              className="h-12 w-12"
                            />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] font-semibold leading-snug text-ink break-words">
                            {labelText}
                          </p>
                          <p className="text-[13px] text-muted">
                            <button
                              type="button"
                              onClick={() => {
                                if (onSelectUser && row.user_id) {
                                  onClose()
                                  onSelectUser(row.user_id)
                                }
                              }}
                              className="text-left font-medium text-ink hover:text-berry"
                            >
                              {personName}
                            </button>
                            {details.length > 0 && ` · ${details.join(' · ')}`}
                          </p>
                          {row.comment && (
                            <p className="mt-0.5 text-sm text-ink break-words">{row.comment}</p>
                          )}
                        </div>
                        <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-bold tabular-nums text-ink">
                          <RatingScoop rating={rowRating} />
                          {formatRatingValue(rowRating)}
                          {ratedSeparately && (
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
                    )
                  })}
                </div>
                {visibleCheckIns.length > SCOOPS_SHOWN && (
                  <button
                    type="button"
                    onClick={() => setShowAllCheckIns((prev) => !prev)}
                    className="btn-text py-2"
                  >
                    {showAllCheckIns ? 'Show fewer' : `Show all ${visibleCheckIns.length} scoops`}
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {onLogAtParlor && (
          <div className="border-t border-line p-4">
            <button
              type="button"
              onClick={() => {
                const target = {
                  id: makerDetails.id,
                  name: makerDetails.name,
                  address: makerDetails.address,
                  city: makerDetails.city,
                  region: makerDetails.region,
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
          </div>
        )}
      </div>
    </div>
  )
}
