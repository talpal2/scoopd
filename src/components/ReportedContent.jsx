import { useCallback, useEffect, useState } from 'react'
import CardDialog from './CardDialog'
import AreYouSure, { DeleteAccountWords } from './AreYouSure'
import { getSmallPhotoUrl } from '../lib/imageUtils'
import {
  deleteAccount,
  groupReports,
  keepReported,
  loadReportedContent,
  removeReported,
} from '../lib/moderation'

/** For admins, from the settings gear: reported scoops and comments, and what to do with each. */
export default function ReportedContent({ onRemoved, onMemberGone, onClose }) {
  const [items, setItems] = useState(null) // Null until loaded
  const [errorMsg, setErrorMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(null) // { what: 'remove' | 'delete', item }
  const stopAsking = useCallback(() => setAsking(null), [])

  const load = useCallback(async () => {
    try {
      setItems(groupReports(await loadReportedContent()))
      setErrorMsg('')
    } catch {
      setErrorMsg('Couldn’t load the reports. Close this and try again.')
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function keep(item) {
    setBusy(true)
    setErrorMsg('')
    try {
      await keepReported(item.id)
      await load()
    } catch {
      setErrorMsg('That didn’t work. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  // The question takes this card's place instead of opening on top of it
  if (asking) {
    const { what, item } = asking
    const thing = item.comment_id ? 'comment' : 'scoop'
    const name = `@${item.author_username}`
    return what === 'remove' ? (
      <AreYouSure
        title={`Are you sure you want to remove this ${thing}?`}
        confirmLabel={`Remove ${thing}`}
        busyLabel="Removing..."
        onClose={stopAsking}
        onConfirm={async () => {
          await removeReported(item.id)
          stopAsking()
          onRemoved()
          await load()
        }}
      >
        <p>
          It’s deleted for everyone
          {item.comment_id ? '' : ', with its photo, comments and Scoop!s'}. It can’t be undone.
        </p>
        <p className="text-[13px] text-muted">We email {name} about it. They keep their account.</p>
      </AreYouSure>
    ) : (
      <AreYouSure
        title={`Are you sure you want to delete ${name}’s account?`}
        confirmLabel="Delete account"
        busyLabel="Deleting..."
        onClose={stopAsking}
        onConfirm={async () => {
          await deleteAccount(item.author_id)
          stopAsking()
          onMemberGone(item.author_id)
          await load()
        }}
      >
        <DeleteAccountWords whose="their" />
      </AreYouSure>
    )
  }

  return (
    <CardDialog title="Reported scoops and comments" onClose={onClose}>
      {errorMsg && (
        <p role="alert" className="notice-error">
          {errorMsg}
        </p>
      )}
      {!items && !errorMsg && <p className="text-sm text-muted">Loading...</p>}
      {items?.length === 0 && (
        <p className="text-[15px] leading-snug text-muted">Nothing to look at. All good!</p>
      )}
      {items?.map((item) => (
        <section
          key={item.id}
          aria-label={`Reported ${item.comment_id ? 'comment' : 'scoop'} by @${item.author_username}`}
          className="space-y-3 rounded-2xl bg-cream p-3.5"
        >
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1 break-words text-[15px] leading-snug text-ink">
              <p className="font-semibold">
                @{item.author_username}’s {item.comment_id ? 'comment' : 'scoop'}
              </p>
              <p className="text-[13px] text-muted">
                {item.comment_id && 'On '}
                {[item.flavor, item.shop].filter(Boolean).join(', ')}
              </p>
              {item.words && <p className="mt-1.5 whitespace-pre-line">“{item.words}”</p>}
            </div>
            {item.photo_url && (
              <a href={item.photo_url} target="_blank" rel="noreferrer" aria-label="See the photo">
                <img
                  src={getSmallPhotoUrl(item.photo_url)}
                  alt=""
                  className="h-16 w-16 shrink-0 rounded-xl object-cover"
                />
              </a>
            )}
          </div>
          <ul className="space-y-1 border-t border-line pt-2.5 text-[13px] leading-snug text-muted">
            {item.reports.map((report) => (
              <li key={report.id} className="break-words">
                <span className="font-semibold text-ink">{report.note}</span>
                {' · '}
                {report.reporter ? `@${report.reporter}` : 'a member who left'}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => keep(item)}
              className="chip bg-white"
            >
              Keep it
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setAsking({ what: 'remove', item })}
              className="chip bg-red-600 font-semibold text-white hover:bg-red-700"
            >
              Remove {item.comment_id ? 'comment' : 'scoop'}
            </button>
            {!item.author_is_admin && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setAsking({ what: 'delete', item })}
                className="chip bg-white text-red-600"
              >
                Delete account
              </button>
            )}
          </div>
        </section>
      ))}
    </CardDialog>
  )
}
