import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { sortPeople } from '../lib/followLists'
import { X } from 'lucide-react'
import { FollowButton, PersonRow } from './PersonRow'
import { leaveSmoothly } from '../lib/leaveSmoothly'

export default function FollowingListModal({
  people, // null until loaded
  loadError = '',
  targetLabel = 'Scooper',
  mode = 'following', // 'following' | 'followers'
  currentUserId,
  followingIds = [],
  onFollowChange,
  onClose,
  onSelectUser,
}) {
  const [errorMsg, setErrorMsg] = useState('')
  const [busyUserId, setBusyUserId] = useState(null)

  const isFollowersMode = mode === 'followers'

  // Someone you unfollow here stays in the list until you close it, in case it was a slip
  const [changedHere, setChangedHere] = useState([])
  const listed = people || []
  const missing = changedHere.filter((person) => !listed.some((p) => p.id === person.id))
  const users = missing.length > 0 ? sortPeople([...listed, ...missing]) : listed
  const loading = !people && !loadError
  const shownError = errorMsg || (people ? '' : loadError)

  async function handleToggleFollow(e, person) {
    e.stopPropagation()
    const otherUserId = person.id
    if (!currentUserId || !otherUserId || otherUserId === currentUserId || busyUserId) {
      return
    }

    setBusyUserId(otherUserId)
    setErrorMsg('')
    const alreadyFollowing = followingIds.includes(otherUserId)

    try {
      if (alreadyFollowing) {
        const { error } = await supabase
          .from('follows')
          .delete()
          .eq('follower_id', currentUserId)
          .eq('following_id', otherUserId)
        if (error) throw error
        setChangedHere((prev) => [...prev.filter((p) => p.id !== otherUserId), person])
      } else {
        const { error } = await supabase
          .from('follows')
          .insert({ follower_id: currentUserId, following_id: otherUserId })
        if (error) throw error
      }

      if (onFollowChange) onFollowChange()
    } catch (err) {
      setErrorMsg(err.message || 'Could not update follow status.')
    } finally {
      setBusyUserId(null)
    }
  }

  const headingTitle = isFollowersMode
    ? `${targetLabel}'s Followers`
    : `${targetLabel} is Following`

  const emptyText = isFollowersMode
    ? 'No followers yet.'
    : 'Not following anyone yet.'

  return (
    <div ref={leaveSmoothly} className="sheet-backdrop fixed inset-0 z-[1200] isolate bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="relative z-10 bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 shadow-xl space-y-3.5 max-h-[85vh] flex flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="sheet-title">{headingTitle}</h3>
            <p className="mt-0.5 text-[13px] text-muted">
              {people ? `${users.length} ${users.length === 1 ? 'scooper' : 'scoopers'}` : '\u00a0'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="sheet-close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {shownError && (
          <div className="notice-error">
            {shownError}
          </div>
        )}

        <div className="overflow-y-auto flex-1">
          {loading ? (
            <p className="text-sm text-muted py-6 text-center">Loading scoopers...</p>
          ) : !people ? null : users.length === 0 ? (
            <p className="text-sm text-muted py-6 text-center">{emptyText}</p>
          ) : (
            <ul className="divide-y divide-line">
              {users.map((u) => (
                <PersonRow
                  key={u.id}
                  person={u}
                  onSelect={() => {
                    if (onSelectUser) onSelectUser(u.id)
                    onClose()
                  }}
                >
                  {Boolean(currentUserId) && u.id !== currentUserId && (
                    <FollowButton
                      isFollowing={followingIds.includes(u.id)}
                      followLabel={isFollowersMode ? 'Follow back' : 'Follow'}
                      disabled={busyUserId === u.id}
                      onClick={(e) => handleToggleFollow(e, u)}
                    />
                  )}
                </PersonRow>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}