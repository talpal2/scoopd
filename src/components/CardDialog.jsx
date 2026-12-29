import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { leaveSmoothly } from '../lib/leaveSmoothly'

/**
 * A pop-up card in the middle of the screen. It's placed outside the page's own markup, so
 * it can open from a scoop card or on top of a shop's page, and clicks in it stay in it.
 */
export default function CardDialog({ title, subtitle, onClose, children }) {
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key !== 'Escape') return
      // Only this card, not the pop-up it opened from
      e.stopImmediatePropagation()
      onClose()
    }
    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [onClose])

  return createPortal(
    <div
      ref={leaveSmoothly}
      onClick={(e) => {
        e.stopPropagation()
        onClose()
      }}
      className="dialog-backdrop fixed inset-0 z-[1300] flex items-center justify-center bg-black/50 p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85dvh] w-full max-w-sm space-y-4 overflow-y-auto rounded-3xl bg-white p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="sheet-title">{title}</h2>
            {subtitle}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="sheet-close">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  )
}
