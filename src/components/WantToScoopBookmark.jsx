import { useState } from 'react'
import { Bookmark } from 'lucide-react'
import { formatRating, getFlavorSummary } from '../lib/flavorBreakdown'
import { useWantToScoop } from '../lib/useWantToScoop'
import { findWant, getScoopShop, getWantsAtShop } from '../lib/wantToScoop'
import CardDialog from './CardDialog'
import { RatingScoop } from './FlavorDisplay'
import WantToScoopAdd from './WantToScoopAdd'

/** Saves someone's scoop to your list. With several flavors, it asks which ones. */
export function ScoopBookmark({ item, currentUserId }) {
  const { wants, add, remove } = useWantToScoop()
  const [choosing, setChoosing] = useState(false)
  const [busy, setBusy] = useState(false)

  const shop = getScoopShop(item)
  if (!shop || !currentUserId || item.user_id === currentUserId) return null

  const { flavors, ratedSeparately } = getFlavorSummary(item)
  const saved = flavors.some((flavor) => findWant(wants, shop, flavor.name))

  async function toggle(flavorName) {
    setBusy(true)
    const want = findWant(wants, shop, flavorName)
    if (want) await remove(want)
    else await add(shop, flavorName ? [flavorName] : [], item.user_id)
    setBusy(false)
  }

  function renderChoice(name, rating) {
    const on = Boolean(findWant(wants, shop, name))
    return (
      <li key={name || 'shop'}>
        <button
          type="button"
          aria-pressed={on}
          disabled={busy}
          onClick={() => toggle(name)}
          className="flex w-full items-center gap-2 py-3 text-left text-[15px] text-ink"
        >
          <span className={`min-w-0 flex-1 break-words ${name ? 'font-semibold' : ''}`}>
            {name || 'Save the shop!'}
          </span>
          {rating != null && (
            <span className="mr-2 flex shrink-0 items-center gap-1.5 font-bold tabular-nums">
              <RatingScoop rating={rating} />
              {formatRating(rating)}
            </span>
          )}
          <Bookmark
            className={`h-5 w-5 shrink-0 ${on ? 'text-berry' : 'text-muted'}`}
            fill={on ? 'currentColor' : 'none'}
          />
        </button>
      </li>
    )
  }

  return (
    <>
      <button
        type="button"
        aria-label={saved ? 'On your Want to Scoop list' : 'Add to Want to Scoop'}
        title="Want to Scoop"
        aria-pressed={saved}
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation()
          if (flavors.length > 1) setChoosing(true)
          else void toggle(flavors[0].name)
        }}
        className={`flex h-10 items-center rounded-full px-3 transition hover:bg-cream ${
          saved ? 'text-berry' : 'text-muted hover:text-ink'
        }`}
      >
        <Bookmark className="h-5 w-5" fill={saved ? 'currentColor' : 'none'} />
      </button>

      {choosing && (
        <CardDialog
          title="Which do you want to scoop?"
          subtitle={<p className="mt-1 text-sm text-muted break-words">At {shop.name}</p>}
          onClose={() => setChoosing(false)}
        >
          <ul className="divide-y divide-line">
            {flavors.map((flavor) =>
              renderChoice(flavor.name, ratedSeparately ? flavor.rating : null)
            )}
            {renderChoice(null)}
          </ul>
        </CardDialog>
      )}
    </>
  )
}

/** Opens the card that saves a shop or its flavors. `small` is only the picture, for lists. */
export function ShopBookmark({ shop, distanceLabel, small = false }) {
  const { wants } = useWantToScoop()
  const [adding, setAdding] = useState(false)
  const saved = getWantsAtShop(wants, shop).length > 0

  return (
    // In a list, a tap here shouldn't also tap the row
    <span className={small ? 'inline-flex' : 'block'} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={small ? `Want to Scoop: ${shop.name}` : undefined}
        aria-pressed={saved}
        title="Want to Scoop"
        onClick={() => setAdding(true)}
        className={
          small
            ? 'flex h-8 w-8 items-center justify-center rounded-full bg-pink-100 text-pink-800 transition hover:bg-pink-200'
            : 'btn-soft h-12 w-full text-base'
        }
      >
        <Bookmark
          className={small ? 'h-4 w-4' : 'h-5 w-5'}
          fill={saved ? 'currentColor' : 'none'}
        />
        {!small && (saved ? 'On your Want to Scoop list' : 'Want to Scoop')}
      </button>
      {adding && (
        <WantToScoopAdd shop={shop} distanceLabel={distanceLabel} onClose={() => setAdding(false)} />
      )}
    </span>
  )
}
