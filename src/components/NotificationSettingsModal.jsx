import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import {
  NOTIFICATION_TYPES,
  loadNotificationTypes,
  saveNotificationType,
} from '../lib/phoneNotifications'
import { leaveSmoothly } from '../lib/leaveSmoothly'

const DEVICE_HELP = {
  on: 'This device gets notifications, even when Scoop’d is closed.',
  off: 'Turn on to get notified on this device, even when Scoop’d is closed.',
  blocked:
    'Turned off in your phone or browser settings. Allow notifications for Scoop’d there first.',
  'needs-home-screen':
    'On iPhone, add Scoop’d to your Home Screen and open it from there to turn these on.',
}

function SwitchRow({ label, hint, on, disabled, onToggle }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={onToggle}
      className="flex w-full items-center gap-3 py-3 text-left disabled:opacity-60"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink">{label}</span>
        {hint && <span className="mt-0.5 block text-[13px] leading-snug text-muted">{hint}</span>}
      </span>
      <span
        className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition ${
          on ? 'bg-pink-600' : 'bg-gray-300'
        }`}
      >
        <span
          className={`h-6 w-6 rounded-full bg-white shadow-xs transition ${on ? 'translate-x-5' : ''}`}
        />
      </span>
    </button>
  )
}

/** Turns notifications on for this device, and picks which kinds the member gets on all of them. */
export default function NotificationSettingsModal({ userId, phoneNotifications, onClose }) {
  const { status, busy, error, turnOn, turnOff } = phoneNotifications
  // Null until loaded
  const [types, setTypes] = useState(null)
  const [saving, setSaving] = useState(false)
  const [typesError, setTypesError] = useState('')
  const isOn = status === 'on'

  useEffect(() => {
    let active = true
    loadNotificationTypes(userId).then((loaded) => {
      if (!active) return
      if (loaded) setTypes(loaded)
      else setTypesError('Couldn’t load your choices. Close this and try again.')
    })
    return () => {
      active = false
    }
  }, [userId])

  async function toggleType(id) {
    const before = types
    const wanted = !types[id]
    setTypes({ ...types, [id]: wanted })
    setSaving(true)
    setTypesError('')
    const { error: saveError } = await saveNotificationType(userId, id, wanted)
    setSaving(false)
    if (saveError) {
      setTypes(before)
      setTypesError('That didn’t save. Check your connection and try again.')
    }
  }

  return createPortal(
    <div
      onClick={onClose}
      ref={leaveSmoothly}
      className="sheet-backdrop fixed inset-0 z-[1300] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Notifications"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="sheet-title">Notifications</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="sheet-close">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-2">
          <SwitchRow
            label="Notifications on this device"
            hint={DEVICE_HELP[status]}
            on={isOn}
            disabled={busy || !['on', 'off'].includes(status)}
            onToggle={isOn ? turnOff : turnOn}
          />
        </div>
        {error && <p className="notice-error mb-2">{error}</p>}

        {isOn && (
          <>
            <h3 className="mt-3 border-t border-line pt-4 text-[13px] font-semibold text-muted">
              Notify me when
            </h3>
            {types && (
              <div className="divide-y divide-line">
                {NOTIFICATION_TYPES.map((type) => (
                  <SwitchRow
                    key={type.id}
                    label={type.label}
                    on={types[type.id]}
                    disabled={saving}
                    onToggle={() => toggleType(type.id)}
                  />
                ))}
              </div>
            )}
            {typesError && <p className="notice-error mt-2">{typesError}</p>}
            <p className="mt-2 text-[13px] text-muted">
              These four apply to all your devices. The bell in Scoop’d always shows everything.
            </p>
          </>
        )}
      </div>
    </div>,
    document.body
  )
}
