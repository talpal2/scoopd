import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { getFlavorSummary } from '../lib/flavorBreakdown'
import VesselPicture from './VesselPicture'

const MOST_DOTS = 6

function Arrow({ label, side, onClick, children }) {
  return (
    // Only with a mouse, which can't swipe
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`absolute top-1/2 hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow-sm transition hover:bg-white [@media(hover:hover)]:flex ${side}`}
    >
      {children}
    </button>
  )
}

/**
 * The top of a shop's page: the photos from its scoops, newest first, to swipe through.
 * Tapping one opens its scoop. With no photos, a cone with the shop's best three flavors.
 */
export default function ShopPhotos({ scoops, bestFlavors, loading, onOpenScoop }) {
  const rowRef = useRef(null)
  const [position, setPosition] = useState(0)
  const withPhotos = scoops.filter((scoop) => scoop.photo_url)
  const count = withPhotos.length
  // A photo can go away while the page is open, when its scoop is edited or deleted
  const current = Math.min(position, Math.max(0, count - 1))

  function goTo(index) {
    const row = rowRef.current
    row?.scrollTo({ left: index * row.clientWidth, behavior: 'smooth' })
  }

  if (loading || count === 0) {
    return (
      <div className="flex h-60 shrink-0 items-center justify-center bg-blush">
        {!loading && (
          <VesselPicture vessel="Waffle Cone" flavors={bestFlavors} className="h-44 w-auto" />
        )}
      </div>
    )
  }

  return (
    <div className="relative h-60 shrink-0 bg-blush">
      <div
        ref={rowRef}
        onScroll={(e) => {
          const { scrollLeft, clientWidth } = e.currentTarget
          if (clientWidth > 0) setPosition(Math.round(scrollLeft / clientWidth))
        }}
        className="flex h-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {withPhotos.map((scoop, index) => {
          const { title } = getFlavorSummary(scoop)
          const person =
            scoop.profiles?.display_name?.trim() || `@${scoop.profiles?.username || 'scooper'}`
          return (
            <button
              key={scoop.id}
              type="button"
              aria-label={`Open ${person}'s scoop: ${title}`}
              onClick={() => onOpenScoop?.(scoop)}
              className="relative h-full w-full shrink-0 snap-center snap-always active:!scale-100"
            >
              <img
                src={scoop.photo_url}
                alt={title}
                loading={index === 0 ? 'eager' : 'lazy'}
                decoding="async"
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-3 left-3 max-w-[60%] truncate rounded-full bg-black/55 px-2.5 py-1 text-xs font-medium text-white">
                {person} · {title}
              </span>
            </button>
          )
        })}
      </div>

      {count > 1 && (
        <>
          {current > 0 && (
            <Arrow label="Previous photo" side="left-3" onClick={() => goTo(current - 1)}>
              <ChevronLeft className="h-5 w-5" />
            </Arrow>
          )}
          {current < count - 1 && (
            <Arrow label="Next photo" side="right-3" onClick={() => goTo(current + 1)}>
              <ChevronRight className="h-5 w-5" />
            </Arrow>
          )}
          <div className="pointer-events-none absolute bottom-3 right-3 flex h-6 items-center gap-1.5 rounded-full bg-black/55 px-2.5 text-xs font-medium tabular-nums text-white">
            {count > MOST_DOTS
              ? `${current + 1} of ${count}`
              : withPhotos.map((scoop, index) => (
                  <span
                    key={scoop.id}
                    className={`h-1.5 w-1.5 rounded-full ${index === current ? 'bg-white' : 'bg-white/45'}`}
                  />
                ))}
          </div>
        </>
      )}
    </div>
  )
}
