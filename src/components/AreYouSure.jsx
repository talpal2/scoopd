import { useState } from 'react'
import CardDialog from './CardDialog'

/** Asks before something that can't be taken back lightly. `onConfirm` can take a while or throw. */
export default function AreYouSure({ title, children, confirmLabel, busyLabel, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function confirm() {
    setBusy(true)
    setFailed(false)
    try {
      await onConfirm()
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <CardDialog title={title} onClose={busy ? () => {} : onClose}>
      <div className="space-y-2 text-[15px] leading-snug text-ink">{children}</div>
      {failed && (
        <p role="alert" className="notice-error">
          That didn’t work. Check your connection and try again.
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={onClose} className="btn-soft flex-1">
          Cancel
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={confirm}
          className="inline-flex h-11 flex-1 items-center justify-center whitespace-nowrap rounded-full bg-red-600 px-4 text-[15px] font-bold text-white transition hover:bg-red-700 disabled:opacity-50"
        >
          {busy ? busyLabel : confirmLabel}
        </button>
      </div>
    </CardDialog>
  )
}

/** What goes when an account is deleted, in both places that ask. */
export function DeleteAccountWords({ whose }) {
  return (
    <>
      <p>
        This deletes {whose} profile, scoops, photos, comments and badges for good. It can’t be
        undone.
      </p>
      <p className="text-[13px] text-muted">
        Shops and flavors stay, because others use them too. Our private backups can keep a copy
        for up to a year. {whose === 'your' ? 'We’ll email you' : 'We email them'} once it’s
        deleted.
      </p>
    </>
  )
}
