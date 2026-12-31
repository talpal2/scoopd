import { useMemo, useState } from 'react'
import { ChevronRight, Loader2 } from 'lucide-react'
import { formatDistance } from '../lib/distanceUnits'
import { distanceMeters, hasValidCoords } from '../lib/geoDistance'
import { RatingScoop } from './FlavorDisplay'

// How many shops are listed at first, and how many "Show more" adds
const SHOPS_SHOWN = 10
const SHOPS_ADDED = 20

/**
 * The Shops tab of a chain: store-bought pints, then every shop we know of, the closest
 * first. `places` are the ones with scoops, and `unsavedShops` the ones nobody has logged
 * at (from loadUnsavedChainShops, or null while they load). Tapping one shows that shop.
 */
export default function ChainShops({
  places,
  members,
  unsavedShops,
  here,
  openedShop,
  formatAverage,
  onPick,
}) {
  const [shownCount, setShownCount] = useState(SHOPS_SHOWN)

  const { pints, shops } = useMemo(() => {
    // Without any idea where the person is, the shops around the opened one come first
    const from = here || openedShop
    const canMeasure = hasValidCoords(from.lat, from.lng)
    const withoutScoops = [
      ...members.filter(
        (maker) =>
          maker.type !== 'packaged_brand' && !places.some((place) => place.maker.id === maker.id)
      ),
      ...(unsavedShops?.data || []),
    ].map((maker) => ({ maker, count: 0 }))
    return {
      pints: places.filter((place) => place.isStoreBought),
      shops: [...places.filter((place) => !place.isStoreBought), ...withoutScoops]
        .map((place) => ({
          ...place,
          meters:
            canMeasure && hasValidCoords(place.maker.lat, place.maker.lng)
              ? distanceMeters(from.lat, from.lng, place.maker.lat, place.maker.lng)
              : Infinity,
        }))
        .sort((a, b) => (a.meters === b.meters ? b.count - a.count : a.meters - b.meters)),
    }
  }, [places, members, unsavedShops, here, openedShop])

  // Showing some before the rest arrive would make the list jump
  if (!unsavedShops) {
    return (
      <div className="py-8 flex items-center justify-center gap-2 text-sm text-muted">
        <Loader2 className="w-4 h-4 animate-spin text-pink-500" />
        <span>Loading shops...</span>
      </div>
    )
  }

  // A rough area is good enough for the order, but not for a number
  const showsDistance = Boolean(here) && !here.isRough
  const left = shops.length - shownCount
  return (
    <div className="divide-y divide-line">
      {[...pints, ...shops.slice(0, shownCount)].map((place) => {
        const { maker, isStoreBought, meters, count, average } = place
        const details = [
          isStoreBought ? 'Store-bought pints' : maker.address,
          showsDistance && Number.isFinite(meters) && formatDistance(meters),
          count > 0 ? `${count} ${count === 1 ? 'scoop' : 'scoops'}` : 'No scoops yet',
        ]
        return (
          <button
            key={maker.id || maker.listingId}
            type="button"
            onClick={() => onPick(maker)}
            className="flex w-full items-center justify-between gap-3 py-2.5 text-left"
          >
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold leading-snug text-ink break-words">
                {isStoreBought
                  ? 'At home'
                  : [maker.city, maker.region || unsavedShops.regions[maker.id]]
                      .filter(Boolean)
                      .join(', ') || maker.name}
              </span>
              <span className="block text-[13px] text-muted break-words">
                {details.filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-[15px] font-bold tabular-nums text-ink">
              {count > 0 && (
                <>
                  <RatingScoop rating={average} />
                  {formatAverage(average)}
                </>
              )}
              <ChevronRight className="-mr-1 w-4 h-4 text-muted" />
            </span>
          </button>
        )
      })}
      {left > 0 && (
        <button
          type="button"
          onClick={() => setShownCount((prev) => prev + SHOPS_ADDED)}
          className="btn-text py-2"
        >
          Show more ({left.toLocaleString('en-US')} left)
        </button>
      )}
      {unsavedShops.error && (
        <p className="py-2.5 text-[13px] text-muted">
          Only shops with scoops are listed, because the rest didn’t load. Close this page and open
          it again to retry.
        </p>
      )}
    </div>
  )
}
