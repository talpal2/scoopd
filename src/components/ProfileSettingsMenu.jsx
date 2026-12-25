import { useEffect, useRef, useState } from 'react'
import { Bell, LogOut, MessageSquare, Pencil, Settings } from 'lucide-react'
import NotificationSettingsModal from './NotificationSettingsModal'
import ReportModal from './ReportModal'
import { leaveSmoothly } from '../lib/leaveSmoothly'

/** The gear on your own profile: edit your profile, phone notifications, send a report or log out. */
export default function ProfileSettingsMenu({ userId, phoneNotifications, onEditProfile, onLogOut }) {
  const { status } = phoneNotifications
  const [open, setOpen] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [choosingNotifications, setChoosingNotifications] = useState(false)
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
        <div ref={leaveSmoothly} className="menu-pop absolute right-0 z-30 mt-1 w-56 rounded-2xl bg-white py-1 text-[15px] font-medium text-ink shadow-lg ring-1 ring-black/5">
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
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                setChoosingNotifications(true)
              }}
              className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-cream"
            >
              <Bell className="h-4 w-4 text-muted" />
              <span className="flex-1">Notifications</span>
              <span className="text-[13px] font-normal text-muted">
                {status === 'on' ? 'On' : 'Off'}
              </span>
            </button>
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
      {choosingNotifications && (
        <NotificationSettingsModal
          userId={userId}
          phoneNotifications={phoneNotifications}
          onClose={() => setChoosingNotifications(false)}
        />
      )}
      {reporting && <ReportModal onClose={() => setReporting(false)} />}
    </div>
  )
}
