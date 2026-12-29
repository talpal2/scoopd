import { useEffect, useState } from 'react'
import { Bookmark, Check, Loader2, Plus } from 'lucide-react'
import { fetchAllRows } from '../lib/fetchAll'
import { formatRating, getCheckInFlavorEntries } from '../lib/flavorBreakdown'
import { toFlavorTitleCase } from '../lib/flavorName'
import { supabase } from '../lib/supabase'
import { useWantToScoop } from '../lib/useWantToScoop'
import { findWant, isSameFlavor } from '../lib/wantToScoop'
import CardDialog from './CardDialog'
import { RatingScoop } from './FlavorDisplay'

const MAX_LOGGED = 12
const MAX_FLAVOR_LETTERS = 120

/** Flavors scooped at a shop, best rated first: [{ name, rating }]. */
async function loadLoggedFlavors(makerId) {
  const { data } = await fetchAllRows(() =>
    supabase
      .from('check_ins')
      .select('id, rating, flavor_breakdown, flavors!inner(name, base_style, maker_id)')
      .eq('flavors.maker_id', makerId)
      .order('id')
  )
  const flavors = []
  for (const entry of (data || []).flatMap(getCheckInFlavorEntries)) {
    const known = flavors.find((flavor) => isSameFlavor(flavor.name, entry.name))
    if (known) known.ratings.push(Number(entry.rating))
    else flavors.push({ name: entry.name, ratings: [Number(entry.rating)] })
  }
  return flavors
    .map(({ name, ratings }) => ({
      name,
      rating: ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length,
    }))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, MAX_LOGGED)
}

/**
 * Adds a shop, or any number of its flavors, to your Want to Scoop list. `shop` is like a
 * row of `makers`, without an `id` if nobody has logged there.
 */
export default function WantToScoopAdd({ shop, distanceLabel = '', onClose, onAdded }) {
  const { wants, add, remove } = useWantToScoop()
  const [logged, setLogged] = useState([])
  const [loading, setLoading] = useState(Boolean(shop.id))
  const [typed, setTyped] = useState('')
  const [own, setOwn] = useState([]) // Flavors typed in here
  const [picked, setPicked] = useState([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!shop.id) return undefined
    let active = true
    loadLoggedFlavors(shop.id)
      .catch(() => [])
      .then((flavors) => {
        if (!active) return
        setLogged(flavors)
        setLoading(false)
      })
    return () => {
      active = false
    }
  }, [shop.id])

  const shopWant = findWant(wants, shop)
  const isPicked = (name) => picked.some((other) => isSameFlavor(other, name))
  const isOnList = (name) => Boolean(findWant(wants, shop, name))

  // Counts a flavor still in the box, typed but never added
  const typedName = toFlavorTitleCase(typed)
  const toSave =
    typedName && !isPicked(typedName) && !isOnList(typedName) ? [...picked, typedName] : picked

  function toggle(name) {
    setPicked((prev) =>
      isPicked(name) ? prev.filter((other) => !isSameFlavor(other, name)) : [...prev, name]
    )
  }

  function addTyped() {
    if (!typedName) return
    if (![...own, ...logged.map((flavor) => flavor.name)].some((n) => isSameFlavor(n, typedName))) {
      setOwn((prev) => [...prev, typedName])
    }
    if (!isPicked(typedName) && !isOnList(typedName)) setPicked((prev) => [...prev, typedName])
    setTyped('')
  }

  async function save(names) {
    setSaving(true)
    const done = await add(shop, names)
    setSaving(false)
    if (!done) return
    onAdded?.()
    onClose()
  }

  function renderFlavor({ name, rating }) {
    const onList = isOnList(name)
    const on = isPicked(name)
    return (
      <button
        key={name}
        type="button"
        aria-pressed={on || onList}
        disabled={onList || saving}
        onClick={() => toggle(name)}
        className={`chip h-auto min-h-9 max-w-full whitespace-normal py-1.5 text-left ${on ? 'chip-on' : ''}`}
      >
        {onList && <Bookmark className="h-4 w-4 shrink-0 text-berry" fill="currentColor" />}
        {on && <Check className="h-4 w-4 shrink-0" />}
        <span className="min-w-0 break-words">{name}</span>
        {rating != null && (
          <span className="flex shrink-0 items-center gap-1 tabular-nums">
            <RatingScoop rating={rating} />
            {formatRating(rating)}
          </span>
        )}
      </button>
    )
  }

  const place = [shop.address || shop.street, shop.city].filter(Boolean).join(', ')
  const isBrand = shop.type === 'packaged_brand'

  return (
    <CardDialog
      title="Want to Scoop"
      onClose={onClose}
      subtitle={
        <>
          <p className="mt-1 text-[15px] font-semibold text-ink break-words">{shop.name}</p>
          <p className="text-sm text-muted break-words">
            {isBrand ? 'Store-bought' : [place, distanceLabel].filter(Boolean).join(' · ')}
          </p>
        </>
      }
    >
      <button
        type="button"
        aria-pressed={Boolean(shopWant)}
        disabled={saving}
        // Flavors picked below are saved along with the shop
        onClick={() => (shopWant ? remove(shopWant) : save([null, ...toSave]))}
        className="btn-soft w-full"
      >
        <Bookmark className="h-5 w-5" fill={shopWant ? 'currentColor' : 'none'} />
        {shopWant ? 'On your list. Tap to remove' : `Save the ${isBrand ? 'brand' : 'shop'}`}
      </button>

      <div className="space-y-3 border-t border-line pt-4">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            addTyped()
          }}
        >
          <label className="field-label mb-2" htmlFor="want-flavor">
            Or save flavors {isBrand ? 'they make' : 'there'}
          </label>
          <div className="flex gap-2">
            <input
              id="want-flavor"
              type="text"
              autoComplete="off"
              maxLength={MAX_FLAVOR_LETTERS}
              placeholder="Type a flavor"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="field min-w-0 flex-1"
            />
            <button type="submit" disabled={!typedName} className="btn-soft shrink-0 px-4">
              <Plus className="h-4 w-4" />
              Add
            </button>
          </div>
        </form>

        {own.length > 0 && (
          <div className="flex flex-wrap gap-2">{own.map((name) => renderFlavor({ name }))}</div>
        )}

        {loading && (
          <p className="flex items-center gap-2 text-[13px] text-muted">
            <Loader2 className="h-4 w-4 animate-spin text-pink-500" />
            Looking for logged flavors...
          </p>
        )}
        {logged.length > 0 && (
          <div className="space-y-2">
            <p className="text-[13px] text-muted">Logged here by fellow scoopers</p>
            <div className="flex flex-wrap gap-2">{logged.map(renderFlavor)}</div>
          </div>
        )}
      </div>

      {toSave.length > 0 && (
        <button
          type="button"
          disabled={saving}
          onClick={() => save(toSave)}
          className="btn-primary sticky bottom-0 h-12 w-full"
        >
          {saving ? 'Saving...' : `Save ${toSave.length} ${toSave.length === 1 ? 'flavor' : 'flavors'}`}
        </button>
      )}
    </CardDialog>
  )
}
