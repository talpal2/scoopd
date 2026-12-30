import { useId, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { changeDay, describeWhenHad, getWhenHadError, toDayValue } from '../lib/scoopDate'

// The line is at the end of the form, so the boxes would open out of sight
const showWhole = (element) => element?.scrollIntoView({ block: 'nearest' })

/**
 * When they had it, for Log and Edit. One quiet line until they tap Change, because most
 * scoops are logged on the spot. `value` is { day, time }, as the date and time boxes have them.
 * `checkIn` is the scoop being edited.
 */
export default function WhenHadPicker({ value, onChange, checkIn }) {
  const [open, setOpen] = useState(false)
  const id = useId()

  if (!open) {
    return (
      <div className="flex items-center gap-1.5 text-sm text-muted">
        <CalendarDays className="h-4 w-4 shrink-0" />
        <span>{describeWhenHad(value)}</span>
        <span aria-hidden="true">·</span>
        <button
          type="button"
          aria-label="Change when you had this"
          onClick={() => setOpen(true)}
          className="btn-text -my-2 py-2"
        >
          Change
        </button>
      </div>
    )
  }

  const error = getWhenHadError(value)

  return (
    <fieldset ref={showWhole} className="min-w-0 scroll-mb-5">
      <legend className="field-label mb-1.5">When did you have this?</legend>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <label htmlFor={`${id}-day`} className="mb-1 block text-[13px] text-muted">
            Day
          </label>
          <input
            id={`${id}-day`}
            type="date"
            required
            min="1900-01-01"
            max={toDayValue(new Date())}
            value={value.day}
            onChange={(e) => onChange(changeDay(value, e.target.value, checkIn))}
            className="field min-w-0 appearance-none"
          />
        </div>
        <div className="min-w-0 flex-1">
          <label htmlFor={`${id}-time`} className="mb-1 block text-[13px] text-muted">
            Time (optional)
          </label>
          <input
            id={`${id}-time`}
            type="time"
            value={value.time}
            onChange={(e) => onChange({ ...value, time: e.target.value })}
            className="field min-w-0 appearance-none"
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-[13px] text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  )
}
