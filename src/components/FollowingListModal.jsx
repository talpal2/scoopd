import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllByIds, fetchAllRows } from '../lib/fetchAll'
import { X, Users, UserPlus, UserCheck } from 'lucide-react'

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
        <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-gray-100">
          <div>
            <h3 className="text-base font-extrabold text-gray-900 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-pink-500" />
              <span>{headingTitle}</span>
            </h3>
            <p className="text-[11px] text-gray-500">
              {users.length} {users.length === 1 ? 'scooper' : 'scoopers'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="overflow-y-auto space-y-2 pr-0.5 flex-1">
          {loading ? (
            <p className="text-xs text-gray-400 py-6 text-center">Loading scoopers...</p>
          ) : users.length === 0 ? (
            <p className="text-xs text-gray-400 py-6 text-center">{emptyText}</p>
          ) : (
            users.map((u) => {
              const label = u.display_name || (u.username ? `@${u.username}` : 'Scooper')
              const canFollow = Boolean(currentUserId) && u.id !== currentUserId
              const isFollowing = followingIds.includes(u.id)
              const isBusy = busyUserId === u.id

              return (
                <div
                  key={u.id}
                  className="w-full p-2.5 rounded-xl border border-pink-100/80 bg-pink-50/20 hover:bg-pink-50 transition flex items-center justify-between gap-2.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (onSelectUser) onSelectUser(u.id)
                      onClose()
                    }}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    {u.avatar_url ? (
                      <img
                        src={u.avatar_url}
                        alt={label}
                        className="w-10 h-10 rounded-xl object-cover border border-pink-200 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-pink-100 text-pink-600 font-extrabold text-sm flex items-center justify-center shrink-0">
                        {(u.display_name || u.username || 'S')[0].toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-gray-900 truncate group-hover:text-pink-600 group-hover:underline">
                        {label}
                      </p>
                      {u.username && (
                        <p className="text-[11px] text-gray-500 truncate">@{u.username}</p>
                      )}
                    </div>
                  </button>

                  {canFollow && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={(e) => handleToggleFollow(e, u.id)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 shrink-0 transition disabled:opacity-50 cursor-pointer ${
                        isFollowing
                          ? 'bg-pink-100 text-pink-700 hover:bg-pink-200'
                          : 'bg-pink-500 text-white hover:bg-pink-600 shadow-2xs'
                      }`}
                    >
                      {isFollowing ? (
                        <>
                          <UserCheck className="w-3 h-3" />
                          <span>Following</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3 h-3" />
                          <span>{isFollowersMode ? 'Follow Back' : 'Follow'}</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}