import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { getFlavorSummary, getStyleLabel } from '../lib/flavorBreakdown'
import { leaveSmoothly } from '../lib/leaveSmoothly'
import PastScoopCard from './PastScoopCard'

// How many cards to draw at a time. More are added as you scroll.
const STEP = 30

/**
 * The scoops behind one of the favorites on a profile, such as every scoop in a Waffle Cone.
 * It stays open under the scoop you tap, so closing that scoop returns to the same place.
 */
export default function FavoriteScoopsModal({
  title,
  label, // What it is a favorite of: "Most common vessel"
  scoops,
  canManage = false,
  deletingId = null,
  onClose,
  onOpen,
  onSelectUser,
  onEdit,
  onDelete,
}) {
  const [shown, setShown] = useState(STEP)
  const backdropRef = useRef(null)
  const listRef = useRef(null)

  const setBackdrop = useCallback((element) => {
    backdropRef.current = element
    return leaveSmoothly(element)
  }, [])

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key !== 'Escape') return
      // Not while a scoop or Edit is open on top of this
      const open = document.querySelectorAll('.dialog-backdrop:not([data-leaving])')
      if (open[open.length - 1] === backdropRef.current) onClose()
    }
    // Before the pop-up on top hears it, while that one is still there
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [onClose])

  const moreRef = useCallback((marker) => {
    if (!marker) return undefined
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setShown((count) => count + STEP)
      },
      { root: listRef.current, rootMargin: '800px' }
    )
    observer.observe(marker)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={setBackdrop}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      className="dialog-backdrop card-space fixed inset-0 z-[1200] isolate flex items-center justify-center bg-black/45"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white shadow-xl"
      >
        <div className="flex items-start justify-between gap-3 px-5 pb-3.5 pt-5">
          <div className="min-w-0">
            <h3 className="sheet-title">{title}</h3>
            <p className="mt-0.5 text-[13px] text-muted">
              {label} · {scoops.length.toLocaleString('en-US')}{' '}
              {scoops.length === 1 ? 'scoop' : 'scoops'}
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="sheet-close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto overscroll-contain px-4 pb-4">
          {scoops.length === 0 && (
            <p className="py-6 text-center text-sm text-muted">No scoops here anymore.</p>
          )}
          {scoops.slice(0, shown).map((item) => {
            const { flavors, ratedSeparately, isCombo, rating } = getFlavorSummary(item)
            return (
              <PastScoopCard
                key={item.id}
                item={item}
                inset
                flavors={flavors}
                ratedSeparately={ratedSeparately}
                rating={rating}
                baseStyle={getStyleLabel(item)}
                isCombo={isCombo}
                canManage={canManage}
                deleting={deletingId === item.id}
                onOpen={() => onOpen(item)}
                onSelectUser={onSelectUser}
                onEdit={() => onEdit(item)}
                onDelete={() => onDelete(item.id)}
              />
            )
          })}
          {shown < scoops.length && (
            <div ref={moreRef} className="py-4 text-center text-sm text-muted">
              Loading more scoops...
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
