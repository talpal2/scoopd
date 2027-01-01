import { useCallback, useEffect, useRef, useState } from 'react'
import { Ban, Bell, Check, Flag, LogOut, MapPin, MessageSquare, Settings, Share, UserX } from 'lucide-react'
import AreYouSure, { DeleteAccountWords } from './AreYouSure'
import BlockedPeople from './BlockedPeople'
import MapAppSettings from './MapAppSettings'
import NotificationSettingsModal from './NotificationSettingsModal'
import ReportModal from './ReportModal'
import ReportedContent from './ReportedContent'
import { leaveSmoothly } from '../lib/leaveSmoothly'
import { deleteAccount, useModeration } from '../lib/moderation'
import { APP_INVITE, shareApp } from '../lib/shareApp'
import { getMapApps, useMapAppId } from '../lib/shopMaps'

function MenuItem({ icon: Icon, danger = false, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 px-4 py-2.5 text-left ${
        danger ? 'text-red-600 hover:bg-red-50' : 'hover:bg-cream'
      }`}
    >
      <Icon className={`h-4 w-4 shrink-0 ${danger ? '' : 'text-muted'}`} />
      {children}
    </button>
  )
}

/**
 * The gear on your own profile: phone notifications, map app, share the app, send a report,
 * blocked people, log out or delete your account. Admins also get the reported content.
 */
export default function ProfileSettingsMenu({
  userId,
  phoneNotifications,
  onLogOut,
  onAccountDeleted,
  onContentChanged,
}) {
  const { isAdmin, onMemberGone } = useModeration()
  const [dialog, setDialog] = useState(null) // null | 'blocked' | 'reported' | 'delete'
  const closeDialog = useCallback(() => setDialog(null), [])
  const { status } = phoneNotifications
  const [open, setOpen] = useState(false)
  const [reporting, setReporting] = useState(false)
  const [choosingNotifications, setChoosingNotifications] = useState(false)
  const [choosingMapApp, setChoosingMapApp] = useState(false)
  const mapAppId = useMapAppId()
  const mapApp = getMapApps('directions').find((app) => app.id === mapAppId)
  // 'copied' or 'failed' when the device has no share menu of its own
  const [linkStatus, setLinkStatus] = useState(null)
  const menuRef = useRef(null)

  useEffect(() => {
    if (!open) return
    function handleOutsideClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [open])

  function openDialog(name) {
    setOpen(false)
    setDialog(name)
  }

  async function handleShare() {
    const result = await shareApp()
    if (result === 'copied' || result === 'failed') setLinkStatus(result)
    else setOpen(false)
  }

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        aria-label="Settings"
        data-tour="settings"
        aria-expanded={open}
        onClick={() => {
          setLinkStatus(null)
          setOpen((prev) => !prev)
        }}
        className="rounded-full p-2 text-ink transition hover:bg-white"
      >
        <Settings className="h-6 w-6" strokeWidth={1.8} />
      </button>

      {open && (
        <div ref={leaveSmoothly} className="menu-pop absolute right-0 z-30 mt-1 w-56 rounded-2xl bg-white py-1 text-[15px] font-medium text-ink shadow-lg ring-1 ring-black/5">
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
              setChoosingMapApp(true)
            }}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-cream"
          >
            <MapPin className="h-4 w-4 text-muted" />
            <span className="flex-1">Map app</span>
            {mapApp && <span className="text-[13px] font-normal text-muted">{mapApp.name}</span>}
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left hover:bg-cream"
          >
            {linkStatus === 'copied' ? (
              <Check className="h-4 w-4 text-pink-600" />
            ) : (
              <Share className="h-4 w-4 text-muted" />
            )}
            <span aria-live="polite">{linkStatus === 'copied' ? 'Invite copied!' : "Share Scoop'd!"}</span>
          </button>
          {linkStatus === 'failed' && (
            <p className="px-4 pb-2.5 text-[13px] font-normal text-muted">
              Copy this to share:{' '}
              <span className="select-all break-words text-ink">{APP_INVITE}</span>
            </p>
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
          <MenuItem icon={Ban} onClick={() => openDialog('blocked')}>
            Blocked people
          </MenuItem>
          {isAdmin && (
            <MenuItem icon={Flag} onClick={() => openDialog('reported')}>
              Reported content
            </MenuItem>
          )}
          <MenuItem icon={LogOut} onClick={onLogOut}>
            Log out
          </MenuItem>
          {/* Admin accounts can't be deleted in the app, so nobody can lose the last one by mistake */}
          {!isAdmin && (
            <MenuItem icon={UserX} danger onClick={() => openDialog('delete')}>
              Delete my account
            </MenuItem>
          )}
        </div>
      )}
      {choosingNotifications && (
        <NotificationSettingsModal
          userId={userId}
          phoneNotifications={phoneNotifications}
          onClose={() => setChoosingNotifications(false)}
        />
      )}
      {choosingMapApp && <MapAppSettings onClose={() => setChoosingMapApp(false)} />}
      {reporting && <ReportModal onClose={() => setReporting(false)} />}
      {dialog === 'blocked' && (
        <BlockedPeople onUnblocked={onContentChanged} onClose={closeDialog} />
      )}
      {dialog === 'reported' && (
        <ReportedContent
          onRemoved={onContentChanged}
          onMemberGone={onMemberGone}
          onClose={closeDialog}
        />
      )}
      {dialog === 'delete' && (
        <AreYouSure
          title="Are you sure you want to delete your account?"
          confirmLabel="Delete my account"
          busyLabel="Deleting..."
          onClose={closeDialog}
          onConfirm={async () => {
            await deleteAccount(userId)
            await onAccountDeleted()
          }}
        >
          <DeleteAccountWords whose="your" />
        </AreYouSure>
      )}
    </div>
  )
}
