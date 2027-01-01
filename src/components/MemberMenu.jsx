import { useCallback, useEffect, useRef, useState } from 'react'
import { Ban, Flag, MoreHorizontal, UserX } from 'lucide-react'
import AreYouSure, { DeleteAccountWords } from './AreYouSure'
import ReportContentDialog from './ReportContentDialog'
import { leaveSmoothly } from '../lib/leaveSmoothly'
import { blockMember, deleteAccount, useModeration } from '../lib/moderation'

function MenuItem({ icon: Icon, danger, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-2 px-3 py-2 text-left font-semibold ${
        danger ? 'text-red-600 hover:bg-red-50' : 'text-gray-700 hover:bg-pink-50/70'
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{children}</span>
    </button>
  )
}

/**
 * The three dots on someone else's scoop, comment or profile: report it (`checkInId` or
 * `commentId`), block them, and for admins, on a profile, delete the account.
 */
export default function MemberMenu({
  member, // { id, username }
  checkInId,
  commentId,
  label,
  canDeleteAccount = false,
  opensUp = false,
  className = '',
}) {
  const { isAdmin, onMemberGone } = useModeration()
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState(null) // null | 'report' | 'block' | 'delete'
  const ref = useRef(null)
  const closeDialog = useCallback(() => setAsking(null), [])
  const name = `@${member.username || 'scooper'}`

  useEffect(() => {
    if (!open) return
    function handleOutsideClick(e) {
      if (!ref.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [open])

  function ask(what) {
    setOpen(false)
    setAsking(what)
  }

  return (
    <div ref={ref} className={`relative shrink-0 ${className}`} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="rounded-full p-2 text-muted transition hover:bg-cream hover:text-ink"
      >
        <MoreHorizontal className="h-5 w-5" />
      </button>

      {open && (
        <div
          ref={leaveSmoothly}
          className={`menu-pop absolute right-0 z-30 w-52 rounded-2xl bg-white py-1 text-sm shadow-lg ring-1 ring-black/5 ${
            opensUp ? 'bottom-full mb-1' : 'mt-1'
          }`}
        >
          {(checkInId || commentId) && (
            <MenuItem icon={Flag} onClick={() => ask('report')}>
              {commentId ? 'Report comment' : 'Report scoop'}
            </MenuItem>
          )}
          <MenuItem icon={Ban} onClick={() => ask('block')}>
            Block {name}
          </MenuItem>
          {canDeleteAccount && isAdmin && (
            <MenuItem icon={UserX} danger onClick={() => ask('delete')}>
              Delete account
            </MenuItem>
          )}
        </div>
      )}

      {asking === 'report' && (
        <ReportContentDialog
          checkInId={checkInId}
          commentId={commentId}
          name={name}
          onBlock={() => setAsking('block')}
          onClose={closeDialog}
        />
      )}
      {asking === 'block' && (
        <AreYouSure
          title={`Block ${name}?`}
          confirmLabel="Block"
          busyLabel="Blocking..."
          onClose={closeDialog}
          onConfirm={async () => {
            await blockMember(member.id)
            closeDialog()
            onMemberGone(member.id)
          }}
        >
          <p>
            You won’t see each other’s profiles, scoops or comments, and you’ll stop following each
            other.
          </p>
          <p className="text-[13px] text-muted">
            We don’t tell them. To undo it, open the gear on your profile and pick Blocked people.
          </p>
        </AreYouSure>
      )}
      {asking === 'delete' && (
        <AreYouSure
          title={`Are you sure you want to delete ${name}’s account?`}
          confirmLabel="Delete account"
          busyLabel="Deleting..."
          onClose={closeDialog}
          onConfirm={async () => {
            await deleteAccount(member.id)
            closeDialog()
            onMemberGone(member.id)
          }}
        >
          <DeleteAccountWords whose="their" />
        </AreYouSure>
      )}
    </div>
  )
}
