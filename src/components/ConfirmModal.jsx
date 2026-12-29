import { AlertTriangle, X } from 'lucide-react'
import { leaveSmoothly } from '../lib/leaveSmoothly'

export default function ConfirmModal({
  title = 'Are you sure?',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  loading = false,
  icon: Icon = AlertTriangle,
  isDanger = true, // Red, for things that delete
  onConfirm,
  onCancel,
}) {
  return (
    <div
      onClick={onCancel}
      ref={leaveSmoothly}
      className="dialog-backdrop fixed inset-0 z-[1300] bg-black/50 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-white shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <span className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                isDanger ? 'bg-red-50 text-red-600' : 'bg-blush text-berry'
              }`}
            >
              <Icon className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-base font-bold text-ink">{title}</h3>
              {message && (
                <p className="text-sm text-muted mt-1 leading-relaxed">{message}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="Close confirmation"
            className="sheet-close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="chip h-10 px-4"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`h-10 px-4 rounded-full text-white text-sm font-bold disabled:opacity-50 ${
              isDanger ? 'bg-red-600 hover:bg-red-700' : 'bg-pink-600 hover:bg-pink-700'
            }`}
          >
            {loading ? 'Working...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}