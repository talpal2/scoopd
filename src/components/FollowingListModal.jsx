import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllByIds, fetchAllRows } from '../lib/fetchAll'
import { X } from 'lucide-react'
import { FollowButton, PersonRow } from './PersonRow'

export default function FollowingListModal({
  targetUserId,
  targetLabel = 'Scooper',
  mode = 'following', // 'following' | 'followers'
  currentUserId,
  followingIds = [],
  onFollowChange,
  onClose,
  onSelectUser,
}) {
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [busyUserId, setBusyUserId] = useState(null)

  const isFollowersMode = mode === 'followers'

  useEffect(() => {
    let active = true
    if (!targetUserId) return

    setLoading(true)
    setErrorMsg('')

    async function loadFollowUsers() {
      const [personColumn, targetColumn] = isFollowersMode
        ? ['follower_id', 'following_id']
        : ['following_id', 'follower_id']

      const { data: followRows, error: followErr } = await fetchAllRows(() =>
        supabase
          .from('follows')
          .select(personColumn)
          .eq(targetColumn, targetUserId)
          .order(personColumn)
      )

      if (!active) return

      if (followErr) {
        setErrorMsg(followErr.message)
        setUsers([])
        setLoading(false)
        return
      }

      const relatedIds = Array.from(
        new Set(
          (followRows || [])
            .map((row) => row[personColumn])
            .filter(Boolean)
        )
      )

      if (relatedIds.length === 0) {
        setUsers([])
        setLoading(false)
        return
      }

      const { data: profilesData, error: profErr } = await fetchAllByIds(relatedIds, (ids) =>
        supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url')
          .in('id', ids)
          .order('id')
      )

      if (!active) return

      if (profErr) {
        setErrorMsg(profErr.message)
        setUsers([])
        setLoading(false)
        return
      }

      const sorted = (profilesData || []).sort((a, b) => {
        const nameA = (a.display_name || a.username || '').toLowerCase()
        const nameB = (b.display_name || b.username || '').toLowerCase()
        return nameA.localeCompare(nameB)
      })

      setUsers(sorted)
      setLoading(false)
    }

    loadFollowUsers()

    return () => {
      active = false
    }
  }, [targetUserId, isFollowersMode])

  async function handleToggleFollow(e, otherUserId) {
    e.stopPropagation()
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
    <div className="fixed inset-0 z-[1200] isolate bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="relative z-10 bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 shadow-xl space-y-3.5 max-h-[85vh] flex flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="sheet-title">{headingTitle}</h3>
            <p className="mt-0.5 text-[13px] text-muted">
              {users.length} {users.length === 1 ? 'scooper' : 'scoopers'}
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

        {errorMsg && (
          <div className="notice-error">
            {errorMsg}
          </div>
        )}

        <div className="overflow-y-auto flex-1">
          {loading ? (
            <p className="text-sm text-muted py-6 text-center">Loading scoopers...</p>
          ) : users.length === 0 ? (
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
                      onClick={(e) => handleToggleFollow(e, u.id)}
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