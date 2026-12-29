import { useEffect } from 'react'
import { Check } from 'lucide-react'
import { leaveSmoothly } from '../lib/leaveSmoothly'

const SHOWN_MS = 7000

/** Says what just went on or came off the Want to Scoop list, with Undo. */
export default function WantToScoopNotice({ notice, onClose }) {
  useEffect(() => {
    if (!notice) return undefined
    const timer = setTimeout(onClose, SHOWN_MS)
    return () => clearTimeout(timer)
  }, [notice, onClose])

  if (!notice) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[1350] mx-auto max-w-lg px-3">
      <div
        key={notice.id}
        ref={leaveSmoothly}
        role="status"
        className="notice-pop pointer-events-auto flex items-center gap-2.5 rounded-2xl bg-ink py-1.5 pl-4 pr-1.5 text-sm leading-snug text-white shadow-lg"
      >
        <Check className="h-5 w-5 shrink-0 text-pink-300" />
        <p className="min-w-0 flex-1 break-words py-1.5">{notice.text}</p>
        {notice.undo ? (
          <button
            type="button"
            onClick={() => {
              onClose()
              void notice.undo()
            }}
            className="h-11 shrink-0 rounded-xl px-3 font-bold text-pink-300 hover:text-white"
          >
            Undo
          </button>
        ) : (
          <button
            type="button"
            onClick={onClose}
            className="h-11 shrink-0 rounded-xl px-3 font-bold text-pink-300 hover:text-white"
          >
            OK
          </button>
        )}
      </div>
    </div>
  )
}
