import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import HomeScreenGuide from './HomeScreenGuide'
import { leaveSmoothly } from '../lib/leaveSmoothly'

/** The Home Screen directions as a card, opened from the new member's list on the Feed. */
export default function HomeScreenModal({ onAdded, onClose }) {
  return createPortal(
    <div
      onClick={onClose}
      ref={leaveSmoothly}
      className="dialog-backdrop card-space fixed inset-0 z-[1300] flex items-center justify-center bg-black/50"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Add Scoop'd! to your Home Screen"
        onClick={(e) => e.stopPropagation()}
        className="max-h-full w-full max-w-sm overflow-y-auto rounded-3xl bg-white p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="sheet-title">Add Scoop&apos;d! to your Home Screen</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="sheet-close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-1 text-[15px] leading-snug text-ink">
          It opens like any other app. On iPhone, you need this to get notifications.
        </p>
        <HomeScreenGuide />
        <button
          type="button"
          onClick={onAdded}
          className="mt-4 w-full rounded-full bg-pink-600 py-3 text-sm font-bold text-white transition hover:bg-pink-700"
        >
          I added it
        </button>
      </div>
    </div>,
    document.body
  )
}
