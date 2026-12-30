import { Loader2 } from 'lucide-react'
import { formatDistance } from '../lib/distanceUnits'

/** What `useShopFinder` found, as a list to tap. */
export default function ShopResults({ results, loading, onPick }) {
  return (
    <>
      <ul className="divide-y divide-line">
        {results.map((shop, idx) => (
          <li key={shop.id || `${shop.name}-${shop.street || ''}-${idx}`}>
            <button
              type="button"
              onClick={() => onPick(shop)}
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
    </>
  )
}
