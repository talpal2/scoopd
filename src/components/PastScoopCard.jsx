import { useEffect, useRef, useState } from 'react'
import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { formatRating } from '../lib/flavorBreakdown'
import { FlavorCone, RatingScoop } from './FlavorDisplay'
import { formatStoreAddress } from './LogScoopModal'

function ScoopMenu({ deleting, onEdit, onDelete }) {
  const [open, setOpen] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const menuRef = useRef(null)

  function closeMenu() {
    setOpen(false)
    setConfirmingDelete(false)
  }

  useEffect(() => {
    if (!open) return
    function handleOutsideClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) closeMenu()
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [open])

  return (
    <div
      ref={menuRef}
      onClick={(e) => e.stopPropagation()}
      className="relative shrink-0 -mt-1.5 -mr-2"
    >
      <button
        type="button"
        aria-label="Scoop options"
        aria-expanded={open}
        onClick={() => {
          setConfirmingDelete(false)
          setOpen((prev) => !prev)
        }}
        className="rounded-full p-2 text-muted transition hover:bg-cream hover:text-ink"
      >
        <MoreHorizontal className="h-5 w-5" />
      </button>

      {open && (
        <div className="absolute right-0 mt-1 w-40 rounded-2xl bg-white shadow-lg ring-1 ring-black/5 py-1 z-30 text-sm">
          {!confirmingDelete ? (
            <>
              <button
                type="button"
                onClick={() => {
                  closeMenu()
                  onEdit()
                }}
                className="w-full px-3 py-2 text-left text-gray-700 hover:bg-pink-50/70 font-semibold flex items-center gap-2"
              >
                <Pencil className="w-3.5 h-3.5 text-gray-500" />
                <span>Edit scoop</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="w-full px-3 py-2 text-left text-red-600 hover:bg-red-50 font-semibold flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete scoop</span>
              </button>
            </>
          ) : (
            <div className="px-2.5 py-2 space-y-1.5">
              <p className="text-[11px] font-bold text-gray-800">Delete this log?</p>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onDelete}
                  disabled={deleting}
                  className="flex-1 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold disabled:opacity-50"
                >
                  {deleting ? 'Deleting...' : 'Confirm'}
                </button>
                <button
                  type="button"
                  onClick={closeMenu}
                  disabled={deleting}
                  className="px-2 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 text-[11px] font-semibold"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// One logged scoop on a profile: used by the Past Scoops tab and the Scoop'd Stack list.
// `flavors` is [{ name, rating }], one bubble each, already in the order to show. The bubbles
// carry their own rating only when `ratedSeparately`. `inset` is for cards inside another card.
export default function PastScoopCard({
  item,
  flavors,
  ratedSeparately = false,
  rating,
  baseStyle,
  isCombo = false,
  inset = false,
  canManage = false,
  deleting = false,
  onOpen,
  onEdit,
  onDelete,
  renderActions,
}) {
  const makerName = item.flavors?.makers?.name
  const formattedAddress = formatStoreAddress(item)
  const tastingNotes = Array.isArray(item.tasting_notes) ? item.tasting_notes : []
  const details = [isCombo && 'Combo', baseStyle, item.vessel, ...tastingNotes].filter(Boolean)
  const dateLabel = item.created_at
    ? new Date(item.created_at).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : ''

  function handleCardClick(e) {
    if (e.target.closest('button, a, input, form, ul')) return
    onOpen?.()
  }

  return (
    <div
      onClick={handleCardClick}
      className={`cursor-pointer space-y-2.5 rounded-[20px] p-4 ${
        inset ? 'bg-cream' : 'bg-white shadow-xs'
      }`}
    >
      <div className="flex items-start gap-3">
        {item.photo_url ? (
          <img
            src={item.photo_url}
            alt={flavors.map((f) => f.name).join(' + ')}
            className="h-14 w-14 shrink-0 rounded-xl object-cover"
          />
        ) : (
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-orange-100">
            <FlavorCone flavors={flavors} className="h-12 w-auto" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          {makerName && (
            <p className="text-[15px] font-semibold leading-snug text-ink break-words">
              {makerName}
            </p>
          )}
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted">
            <RatingScoop rating={rating} />
            <span className="text-[15px] font-bold tabular-nums text-ink">
              {formatRating(rating)}
            </span>
            {ratedSeparately && <span>avg</span>}
            {dateLabel && <span>· {dateLabel}</span>}
          </p>
        </div>
        {canManage && <ScoopMenu deleting={deleting} onEdit={onEdit} onDelete={onDelete} />}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {flavors.map((flavor, idx) => (
          <span
            key={`${flavor.name}-${idx}`}
            className={`inline-flex max-w-full items-center gap-1.5 rounded-2xl px-2.5 py-1 text-sm font-medium leading-snug text-ink ${
              inset ? 'bg-white' : 'bg-blush'
            }`}
          >
            {ratedSeparately && <RatingScoop rating={flavor.rating} className="h-3.5 w-3.5" />}
            <span className="min-w-0 break-words">{flavor.name}</span>
            {ratedSeparately && (
              <span className="shrink-0 font-bold tabular-nums">{formatRating(flavor.rating)}</span>
            )}
          </span>
        ))}
      </div>

      {details.length > 0 && (
        <p className="text-[13px] leading-snug text-muted">{details.join(' · ')}</p>
      )}

      {item.comment && (
        <p className="text-[15px] leading-snug text-ink break-words">{item.comment}</p>
      )}

      {formattedAddress && (
        <p title={formattedAddress} className="truncate text-[13px] text-muted">
          {formattedAddress}
        </p>
      )}

      {renderActions?.()}
    </div>
  )
}
