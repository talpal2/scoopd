import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bookmark,
  ChevronRight,
  Globe,
  IceCreamCone,
  Loader2,
  Lock,
  MapPin,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { filterCatalogAgainstMakers, findCatalogBrandMatches } from '../lib/brandMatching'
import { HOMEMADE_MAKER_NAME } from '../lib/checkInPlace'
import { formatDistance } from '../lib/distanceUnits'
import { fetchAllRows } from '../lib/fetchAll'
import { getCoordsWithoutAsking, getLastArea, getLastScoopArea } from '../lib/myLocation'
import { searchMakers, sortByDistance, useShopSearch } from '../lib/shopSearch'
import { supabase } from '../lib/supabase'
import { loadWants, useWantToScoop } from '../lib/useWantToScoop'
import { findWant, getWantedShop } from '../lib/wantToScoop'
import ConfirmModal from './ConfirmModal'
import ShopMapLinks from './ShopMapLinks'
import WantToScoopAdd from './WantToScoopAdd'

const MAX_RESULTS = 12
const MAX_BRANDS = 3
const NO_MAKERS = []
const getKindLabel = (type) => (type === 'packaged_brand' ? 'Brand' : 'Shop')

/** Finds any shop or brand, logged or not, and opens the card that saves it. */
function AddSearch({ userId }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(false)
  const [makers, setMakers] = useState(null)
  const [adding, setAdding] = useState(null)
  const inputRef = useRef(null)

  useEffect(() => {
    if (!active) return undefined
    let current = true
    fetchAllRows(() => supabase.from('makers').select('*').order('name').order('id')).then(
      ({ data }) => {
        if (!current) return
        setMakers(
          (data || []).filter(
            (maker) => maker.name.trim().toLowerCase() !== HOMEMADE_MAKER_NAME.toLowerCase()
          )
        )
      }
    )
    return () => {
      current = false
    }
  }, [active])

  const text = query.trim()
  const known = makers || NO_MAKERS
  const savedShops = useMemo(
    () => (text ? searchMakers(known, text, getKindLabel) : NO_MAKERS),
    [known, text]
  )
  const { shops, loadingMap } = useShopSearch({
    userId,
    query,
    savedShops,
    makers: known,
    // Saved shops first, so one that's already logged keeps its scoops
    isOpen: Boolean(makers) && Boolean(text),
    searchingMap: true,
  })
  const brands = useMemo(
    () =>
      text && makers
        ? findCatalogBrandMatches(text, filterCatalogAgainstMakers(undefined, makers), MAX_BRANDS)
        : [],
    [makers, text]
  )
  const results = [
    ...shops.slice(0, MAX_RESULTS),
    ...brands.map((brand) => ({ name: brand.name, type: 'packaged_brand' })),
  ].map(({ isMapSpot, id, ...shop }) => ({ ...shop, id: isMapSpot ? null : id }))
  const loading = !makers || loadingMap

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
        <input
          ref={inputRef}
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          value={query}
          onFocus={() => setActive(true)}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search for a shop to add"
          aria-label="Search for a shop to add to your list"
          className="field rounded-full bg-white pl-11 pr-11 shadow-xs"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setQuery('')
              inputRef.current?.focus()
            }}
            className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full p-2.5 text-muted hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {text && (
        <div className="mt-2 overflow-hidden rounded-[20px] bg-white shadow-xs">
          <ul className="divide-y divide-line">
            {results.map((shop, idx) => (
              <li key={shop.id || `${shop.name}-${shop.street || ''}-${idx}`}>
                <button
                  type="button"
                  onClick={() => setAdding(shop)}
                  className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left transition hover:bg-cream"
                >
                  <span className="min-w-0">
                    <span className="block text-base font-semibold leading-snug text-ink break-words">
                      {shop.name}
                    </span>
                    <span className="block text-[13px] text-muted break-words">
                      {[shop.address || shop.street, shop.city, shop.region]
                        .filter(Boolean)
                        .join(', ') || (shop.type === 'packaged_brand' ? 'Store-bought' : '')}
                    </span>
                  </span>
                  <span className="shrink-0 text-[13px] tabular-nums text-muted">
                    {formatDistance(shop.distanceMeters)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {loading ? (
            <p className="flex items-center gap-2 px-4 py-3 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin text-pink-500" />
              Looking for shops...
            </p>
          ) : (
            results.length === 0 && (
              <p className="px-4 py-3 text-sm text-muted">
                No shops found. Try its full name, or add the city.
              </p>
            )
          )}
        </div>
      )}

      {adding && (
        <WantToScoopAdd
          shop={adding}
          distanceLabel={formatDistance(adding.distanceMeters)}
          onClose={() => setAdding(null)}
          onAdded={() => setQuery('')}
        />
      )}
    </div>
  )
}

function PublicSwitch({ userId, isPublic, onChanged }) {
  const [asking, setAsking] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const Icon = isPublic ? Globe : Lock

  async function change(next) {
    setSaving(true)
    setErrorMsg('')
    const { error } = await supabase
      .from('profiles')
      .update({ want_to_scoop_public: next })
      .eq('id', userId)
    if (error) setErrorMsg('That didn’t save. Check your connection and try again.')
    else await onChanged()
    setSaving(false)
    setAsking(false)
  }

  return (
    <div className="rounded-[20px] bg-white px-4 py-3 shadow-xs">
      <div className="flex items-center gap-3">
        <Icon className={`h-5 w-5 shrink-0 ${isPublic ? 'text-berry' : 'text-muted'}`} />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">
            {isPublic ? 'Public list' : 'Private list'}
          </p>
          <p className="text-[13px] text-muted">
            {isPublic ? "Anyone on Scoop'd can see it" : 'Only you can see it'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isPublic}
          aria-label="Public list"
          disabled={saving}
          onClick={() => (isPublic ? change(false) : setAsking(true))}
          className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition ${
            isPublic ? 'bg-pink-600' : 'bg-gray-300'
          }`}
        >
          <span
            className={`h-6 w-6 rounded-full bg-white shadow transition ${
              isPublic ? 'translate-x-5' : ''
            }`}
          />
        </button>
      </div>
      {errorMsg && <p className="notice-error mt-2">{errorMsg}</p>}
      {asking && (
        <ConfirmModal
          title="Make your list public?"
          message="Anyone on Scoop'd will be able to see every shop and flavor on your Want to Scoop list. You can make it private again anytime."
          confirmLabel="Make public"
          cancelLabel="Keep private"
          icon={Globe}
          isDanger={false}
          loading={saving}
          onConfirm={() => change(true)}
          onCancel={() => setAsking(false)}
        />
      )}
    </div>
  )
}

function WantRow({ want, isOwn, opened, onToggle, onLog, onOpenShop }) {
  const { wants, add, remove } = useWantToScoop()
  const [busy, setBusy] = useState(false)
  const shop = getWantedShop(want)
  const Icon = want.flavor_name ? IceCreamCone : MapPin
  const isBrand = want.shop_type === 'packaged_brand'
  const mine = isOwn ? want : findWant(wants, shop, want.flavor_name)
  const from = want.from_user?.display_name || want.from_user?.username
  const canOpen = shop.lat != null || Boolean(want.maker_id) || isOwn

  async function toggleMine() {
    setBusy(true)
    if (mine) await remove(mine)
    else await add(shop, want.flavor_name ? [want.flavor_name] : [])
    setBusy(false)
  }

  return (
    <li className="px-4 py-3.5">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blush text-berry">
          <Icon className="h-[18px] w-[18px]" />
        </span>
        <div
          onClick={canOpen ? onToggle : undefined}
          className={`min-w-0 flex-1 ${canOpen ? 'cursor-pointer' : ''}`}
        >
          <p className="text-base leading-snug text-ink break-words">
            {want.flavor_name ? (
              <>
                <span className="font-semibold">{want.flavor_name}</span>{' '}
                <span className="text-muted">at</span> {want.shop_name}
              </>
            ) : (
              <span className="font-semibold">{want.shop_name}</span>
            )}
          </p>
          <p className="text-[13px] text-muted">
            {isBrand
              ? 'Store-bought'
              : [want.city, formatDistance(want.distanceMeters)].filter(Boolean).join(' · ')}
          </p>
          {from && <p className="text-[13px] text-muted break-words">From {from}&apos;s scoop</p>}
        </div>
        {isOwn ? (
          <button
            type="button"
            aria-label={`Log ${want.flavor_name || 'a scoop'} at ${want.shop_name}`}
            onClick={() => onLog(want)}
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-pink-100 pl-2.5 pr-3 text-[13px] font-bold text-pink-800 transition hover:bg-pink-200"
          >
            <Plus className="h-4 w-4" />
            Log
          </button>
        ) : (
          <button
            type="button"
            aria-label={mine ? 'On your Want to Scoop list' : 'Add to your Want to Scoop list'}
            aria-pressed={Boolean(mine)}
            disabled={busy}
            onClick={toggleMine}
            className={`-mt-1 rounded-full p-2 transition hover:bg-cream ${mine ? 'text-berry' : 'text-muted'}`}
          >
            <Bookmark className="h-5 w-5" fill={mine ? 'currentColor' : 'none'} />
          </button>
        )}
        {canOpen && (
          <button
            type="button"
            aria-label="More options"
            aria-expanded={opened}
            onClick={onToggle}
            className="-mr-2 -mt-0.5 shrink-0 rounded-full p-2 text-muted transition hover:bg-cream hover:text-ink"
          >
            <MoreHorizontal className="h-5 w-5" />
          </button>
        )}
      </div>

      {opened && (
        <div className="screen-in mt-3 space-y-2 pl-12">
          {want.address && (
            <p className="text-[13px] text-muted break-words">
              {[want.address, want.city, want.region].filter(Boolean).join(', ')}
            </p>
          )}
          {shop.lat != null && <ShopMapLinks shop={shop} />}
          <div className="flex flex-wrap gap-x-5">
            {want.maker_id && (
              <button type="button" onClick={() => onOpenShop(want)} className="btn-text py-2">
                {isBrand ? 'See its scoops' : "See the shop's page"}
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
            {isOwn && (
              <button type="button" onClick={() => remove(want)} className="btn-text py-2">
                <Trash2 className="h-4 w-4" />
                Remove
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  )
}

/** The Want to Scoop tab of a profile: your own list, or someone else's public one. */
export default function WantToScoopList({
  userId,
  isOwn,
  isPublic,
  refreshKey = 0,
  onPublicChanged,
  onLog,
  onOpenShop,
}) {
  const own = useWantToScoop()
  const [theirs, setTheirs] = useState(null)
  const [failed, setFailed] = useState(false)
  const [show, setShow] = useState('all')
  const [openedId, setOpenedId] = useState(null)
  const [here, setHere] = useState(getLastArea)

  useEffect(() => {
    if (isOwn) return undefined
    let active = true
    loadWants(userId).then(({ data, error }) => {
      if (!active) return
      setFailed(Boolean(error))
      if (!error) setTheirs(data || [])
    })
    return () => {
      active = false
    }
  }, [isOwn, userId, refreshKey])

  // Never makes the phone ask for location
  const viewerId = own.userId
  useEffect(() => {
    let active = true
    getCoordsWithoutAsking().then(async (coords) => {
      const area = coords || getLastArea() || (await getLastScoopArea(viewerId))
      if (active && area) setHere(area)
    })
    return () => {
      active = false
    }
  }, [viewerId, refreshKey])

  const wants = isOwn ? own.wants : theirs || NO_MAKERS
  const loaded = isOwn ? own.loaded : Boolean(theirs)
  const sorted = useMemo(() => sortByDistance(wants, here), [wants, here])
  const flavorCount = wants.filter((want) => want.flavor_name).length
  const groups = [
    { id: 'all', label: 'All', count: wants.length },
    { id: 'shops', label: 'Shops', count: wants.length - flavorCount },
    { id: 'flavors', label: 'Flavors', count: flavorCount },
  ]
  const hasBoth = flavorCount > 0 && flavorCount < wants.length
  const shownGroup = hasBoth ? show : 'all'
  const shown = sorted.filter(
    (want) => shownGroup === 'all' || Boolean(want.flavor_name) === (shownGroup === 'flavors')
  )

  return (
    <section className="screen-in space-y-3">
      {isOwn && <AddSearch userId={userId} />}
      {isOwn && <PublicSwitch userId={userId} isPublic={isPublic} onChanged={onPublicChanged} />}

      {hasBoth && (
        <div className="flex gap-2">
          {groups.map((group) => (
            <button
              key={group.id}
              type="button"
              aria-pressed={shownGroup === group.id}
              onClick={() => setShow(group.id)}
              className={`chip ${shownGroup === group.id ? 'chip-on' : 'bg-white'}`}
            >
              {group.label} <span className="tabular-nums">{group.count}</span>
            </button>
          ))}
        </div>
      )}

      {shown.length > 0 ? (
        <ul className="divide-y divide-line overflow-hidden rounded-[20px] bg-white shadow-xs">
          {shown.map((want) => (
            <WantRow
              key={want.id}
              want={want}
              isOwn={isOwn}
              opened={openedId === want.id}
              onToggle={() => setOpenedId((prev) => (prev === want.id ? null : want.id))}
              onLog={onLog}
              onOpenShop={onOpenShop}
            />
          ))}
        </ul>
      ) : (
        <div className="rounded-[20px] bg-white p-6 text-center shadow-xs">
          {failed ? (
            <p className="text-sm text-muted">Could not load this list. Pull down to try again.</p>
          ) : !loaded ? (
            <p className="text-sm text-muted">Loading...</p>
          ) : isOwn ? (
            <>
              <p className="text-base font-bold text-ink">What do you want to scoop next?</p>
              <p className="mt-1 text-sm text-muted">
                Search for a shop above, or tap the bookmark on a friend&apos;s scoop. It comes off
                your list once you log it.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted">Nothing on this list right now.</p>
          )}
        </div>
      )}
    </section>
  )
}
