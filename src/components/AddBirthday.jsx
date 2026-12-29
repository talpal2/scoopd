import { useState } from 'react'
import { X } from 'lucide-react'
import { formatBirthday, saveBirthday } from '../lib/birthday'
import BirthdayPicker from './BirthdayPicker'

const CLOSED_KEY = 'scoopd_add_birthday_closed'

function readClosed() {
  try {
    return Boolean(window.localStorage.getItem(CLOSED_KEY))
  } catch {
    return false
  }
}

/** Asks for your birthday in Award Badges. It goes away once saved or closed. */
export default function AddBirthday({ userId }) {
  const [closed, setClosed] = useState(readClosed)
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState({ month: 0, day: 0 })
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  if (closed) return null

  function close() {
    setClosed(true)
    try {
      window.localStorage.setItem(CLOSED_KEY, '1')
    } catch {
      // It will ask again next time
    }
  }

  async function save() {
    setSaving(true)
    setErrorMsg('')
    try {
      await saveBirthday(userId, formatBirthday(picked.month, picked.day))
    } catch (err) {
      setErrorMsg(err.message || 'Could not save your birthday.')
      setSaving(false)
    }
  }

  return (
    <div className="rounded-2xl bg-cream p-3">
      <div className="flex items-center gap-2.5">
        <span className="shrink-0 text-xl leading-6" aria-hidden="true">
          🎂
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">When&apos;s your birthday?</p>
          <p className="text-[13px] leading-snug text-muted">There&apos;s a badge for that day.</p>
        </div>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className="btn-text shrink-0">
            Add
          </button>
        )}
        <button
          type="button"
          onClick={close}
          aria-label="Don't ask for my birthday"
          className="-mr-1 shrink-0 p-1.5 text-muted hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {open && (
        <div className="mt-3 space-y-2">
          <BirthdayPicker value={picked} onChange={setPicked} className="field bg-white" />
          <p className="text-[13px] leading-snug text-muted">
            Other members can&apos;t see it, but a badge you earn that day shows on the scoop.
          </p>
          {errorMsg && <p className="text-[13px] text-red-700">{errorMsg}</p>}
          <button
            type="button"
            disabled={saving || !picked.month || !picked.day}
            onClick={save}
            className="btn-primary w-full"
          >
            {saving ? 'Saving...' : 'Save birthday'}
          </button>
        </div>
      )}
    </div>
  )
}
