import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { getMapApps, rememberMapApp } from '../lib/shopMaps'
import { leaveSmoothly } from '../lib/leaveSmoothly'

/** Asks which map app to use, and opens `kind` ('directions' or 'page') for `shop` in it. */
export default function MapAppPicker({ shop, kind, onClose }) {
  // Outside the page's own markup, which would keep it under the bottom bar.
  // Clicks would still reach the shop underneath, so they stop here.
  return createPortal(
    <div
      onClick={(e) => {
        e.stopPropagation()
        onClose()
      }}
      ref={leaveSmoothly}
      className="sheet-backdrop fixed inset-0 z-[1300] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose a map app"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg space-y-4 rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="sheet-title">
              {kind === 'directions' ? 'Open directions in' : 'See this shop in'}
            </h2>
            <p className="mt-0.5 text-[13px] text-muted">
              We’ll remember your pick on this device. You can change it anytime.
            </p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="sheet-close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-2">
          {getMapApps(kind).map((app) => (
            // A real link, because phones only hand those over to the app
            <a
              key={app.id}
              href={app[kind](shop)}
              target="_blank"
              rel="noopener noreferrer"
              // Closes a moment later, so the link is still there while it opens
              onClick={() =>
                setTimeout(() => {
                  rememberMapApp(app)
                  onClose()
                }, 0)
              }
              className="btn-soft h-12 w-full"
            >
              {app.name}
            </a>
          ))}
        </div>
      </div>
    </div>,
    document.body
  )
}
