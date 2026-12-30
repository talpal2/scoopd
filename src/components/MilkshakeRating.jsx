import { CupSoda } from 'lucide-react'
import ConfirmModal from './ConfirmModal'

/** "Rate as a combo" or "Rate each one", for more than one flavor. */
export function RatingModePicker({ ratingMode, onPick, showComboOnly }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        {[
          ['combo', 'Rate as a combo'],
          ['individual', 'Rate each one'],
        ].map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            aria-pressed={ratingMode === mode}
            onClick={() => onPick(mode)}
            className={`chip h-10 justify-center ${ratingMode === mode ? 'chip-on' : ''}`}
          >
            {label}
          </button>
        ))}
      </div>
      {showComboOnly && (
        <p role="status" className="notice">
          Milkshakes get one combo rating, since the flavors are all blended together.
        </p>
      )}
    </>
  )
}

/** Asks before a scoop with separate ratings becomes a milkshake. */
export function MilkshakeSwitch({ milkshake }) {
  if (!milkshake.asking) return null
  return (
    <ConfirmModal
      title="Switch to one combo rating?"
      message="Milkshake flavors are blended together, so they’re rated as a combo. Your separate ratings will become one, starting at their average."
      icon={CupSoda}
      isDanger={false}
      confirmLabel="Make it a milkshake"
      cancelLabel="Not now"
      onConfirm={milkshake.confirmSwitch}
      onCancel={milkshake.cancelSwitch}
    />
  )
}
