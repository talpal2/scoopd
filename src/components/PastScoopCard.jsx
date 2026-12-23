import { useEffect, useRef, useState } from 'react'
import { MoreVertical, Pencil, Trash2 } from 'lucide-react'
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
      className="relative shrink-0 -my-1 -mr-1.5"
    >
      <button
        type="button"
        aria-label="Scoop options"
        aria-expanded={open}
        onClick={() => {
          setConfirmingDelete(false)
          setOpen((prev) => !prev)
        }}
        className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800 transition"
      >
        <MoreVertical className="w-4 h-4" />
      </button>

      {open && (
        <div className="absolute right-0 mt-1 w-40 rounded-xl bg-white border border-pink-100 shadow-lg py-1 z-30 text-xs">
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
// `flavors` is [{ name, rating }], one bubble each; leave `rating` out when the flavors share one.
export default function PastScoopCard({
  item,
  flavors,
  ratingLabel,
  baseStyle,
  isCombo = false,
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

  const address = formattedAddress ? (
    <p title={formattedAddress} className="min-w-0 truncate text-[10px] text-gray-500">
      {formattedAddress}
    </p>
  ) : null

  function handleCardClick(e) {
    if (e.target.closest('button, a, input, form, ul')) return
    onOpen?.()
  }

  return (
    <div
      onClick={handleCardClick}
      className="rounded-xl border border-pink-100/80 bg-pink-50/20 p-2.5 space-y-1.5 cursor-pointer hover:border-pink-200 transition"
    >
      <div className="flex items-center gap-2.5">
        {item.photo_url ? (
          <img
            src={item.photo_url}
            alt={flavors.map((f) => f.name).join(' + ')}
            className="w-11 h-11 rounded-lg object-cover shrink-0 border border-pink-100"
          />
        ) : (
          <div className="w-11 h-11 rounded-lg bg-pink-100/70 text-pink-500 flex items-center justify-center text-lg shrink-0">
            🍦
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center justify-between gap-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="px-2 py-0.5 rounded-lg bg-pink-100 text-pink-700 font-extrabold text-[11px]">
                {ratingLabel} / 5.0
              </span>
              {item.created_at && (
                <span className="text-[10px] text-gray-500">
                  {new Date(item.created_at).toLocaleDateString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </span>
              )}
            </div>
            {canManage && <ScoopMenu deleting={deleting} onEdit={onEdit} onDelete={onDelete} />}
          </div>
          {makerName && (
            <p className="text-[11px] font-semibold leading-snug text-pink-600 break-words">
              {makerName}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1">
        {flavors.map((flavor, idx) => (
          <span
            key={`${flavor.name}-${idx}`}
            className="inline-flex max-w-full items-center gap-1.5 px-2 py-0.5 rounded-xl bg-pink-50 border border-pink-200 text-[11px] font-bold leading-snug text-gray-900"
          >
            <span className="min-w-0 break-words">{flavor.name}</span>
            {flavor.rating != null && (
              <span className="shrink-0 font-extrabold text-pink-600">
                {Number(flavor.rating).toFixed(1)}★
              </span>
            )}
          </span>
        ))}
      </div>

      {(isCombo || baseStyle || item.vessel || tastingNotes.length > 0) && (
        <div className="flex flex-wrap items-center gap-1 text-[10px]">
          {isCombo && (
            <span className="px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 font-bold text-pink-700">
              Combo Scoop
            </span>
          )}
          {baseStyle && (
            <span className="px-1.5 py-0.5 rounded bg-pink-50 border border-pink-200 text-pink-700 font-medium">
              {baseStyle}
            </span>
          )}
          {item.vessel && (
            <span className="px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
              {item.vessel}
            </span>
          )}
          {tastingNotes.map((tag) => (
            <span
              key={tag}
              className="px-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 font-medium text-amber-900"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      {item.comment && <p className="text-xs text-gray-700 break-words">{item.comment}</p>}

      {renderActions ? renderActions(address) : address}
    </div>
  )
}
