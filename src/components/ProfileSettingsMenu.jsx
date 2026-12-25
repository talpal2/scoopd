import { useEffect, useRef, useState } from 'react'
import { Bell, LogOut, MessageSquare, Pencil, Settings } from 'lucide-react'
import ReportModal from './ReportModal'

const NOTIFICATION_HELP = {
  blocked: "Turned off in your phone or browser settings. Allow notifications for Scoop'd there first.",
  'needs-home-screen': "On iPhone, add Scoop'd to your Home Screen and open it from there to turn these on.",
}

/** The gear on your own profile: edit your profile, phone notifications, send a report or log out. */
export default function ProfileSettingsMenu({ phoneNotifications, onEditProfile, onLogOut }) {
  const { status, busy, error, turnOn, turnOff } = phoneNotifications
  const notificationHelp = error || NOTIFICATION_HELP[status]
  const [open, setOpen] = useState(false)
  const [reporting, setReporting] = useState(false)
  const menuRef = useRef(null)

  useEffect(() => {
    if (!open) return
    function handleOutsideClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [open])

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        aria-label="Settings"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="rounded-full p-2 text-ink transition hover:bg-white"
      >
        <Settings className="h-6 w-6" strokeWidth={1.8} />
      </button>

      {open && (
        <div className="absolute right-0 z-30 mt-1 w-64 rounded-2xl bg-white py-1 text-[15px] font-medium text-ink shadow-lg ring-1 ring-black/5">
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              onEditProfile()
            }}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-cream"
          >
            <Pencil className="h-4 w-4 text-muted" />
            Edit profile
          </button>
          {status && status !== 'unavailable' && (
            <div className="px-4 py-2.5">
              <button
                type="button"
                role="switch"
                aria-checked={status === 'on'}
                disabled={busy || Boolean(NOTIFICATION_HELP[status])}
                onClick={status === 'on' ? turnOff : turnOn}
                className="flex w-full items-center gap-2.5 text-left disabled:opacity-60"
              >
                <Bell className="h-4 w-4 text-muted" />
                <span className="flex-1">Notifications</span>
                <span
                  className={`flex h-6 w-10 shrink-0 items-center rounded-full p-0.5 transition ${
                    status === 'on' ? 'justify-end bg-pink-600' : 'justify-start bg-gray-300'
                  }`}
                >
                  <span className="h-5 w-5 rounded-full bg-white shadow-xs" />
                </span>
              </button>
              {notificationHelp && (
                <p className="mt-1.5 text-[13px] font-normal leading-snug text-muted">
                  {notificationHelp}
                </p>
              )}
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen(false)
              setReporting(true)
            }}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-cream"
          >
            <MessageSquare className="h-4 w-4 text-muted" />
            Report a bug or idea
          </button>
          <button
            type="button"
            onClick={onLogOut}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-cream"
          >
            <LogOut className="h-4 w-4 text-muted" />
            Log out
          </button>
        </div>
      )}
      {reporting && <ReportModal onClose={() => setReporting(false)} />}
    </div>
  )
}
