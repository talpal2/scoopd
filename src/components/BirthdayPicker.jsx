import { getDaysInMonth, MONTHS } from '../lib/birthday'

/** Month and day lists. `value` is { month, day }, with 0 for one that isn't picked. */
export default function BirthdayPicker({ value, onChange, className = 'field' }) {
  const { month, day } = value

  function changeMonth(nextMonth) {
    onChange({ month: nextMonth, day: day > getDaysInMonth(nextMonth) ? 0 : day })
  }

  return (
    <div className="flex gap-2">
      <select
        aria-label="Birthday month"
        value={month}
        onChange={(e) => changeMonth(Number(e.target.value))}
        className={`${className} min-w-0 flex-[2]`}
      >
        <option value={0}>Month</option>
        {MONTHS.map((name, index) => (
          <option key={name} value={index + 1}>
            {name}
          </option>
        ))}
      </select>
      <select
        aria-label="Birthday day"
        value={day}
        onChange={(e) => onChange({ month, day: Number(e.target.value) })}
        className={`${className} min-w-0 flex-1`}
      >
        <option value={0}>Day</option>
        {Array.from({ length: getDaysInMonth(month) }, (_, index) => (
          <option key={index} value={index + 1}>
            {index + 1}
          </option>
        ))}
      </select>
    </div>
  )
}
