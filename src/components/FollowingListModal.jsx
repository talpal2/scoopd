import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { X, Loader2, Users } from 'lucide-react'

export default function FollowingListModal({
  targetUserId,
  targetLabel = 'This Scooper',
  onClose,
  onSelectUser,
}) {
  const [followedUsers, setFollowedUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (!targetUserId) return
    let active = true
    setLoading(true)
    setErrorMsg('')

    async function loadFollowing() {
      const { data, error } = await supabase
        .from('follows')
        .select(`
          following_id,
          profiles:following_id (
            id,
            display_name,
            username,
            avatar_url
          )
        `)
        .eq('follower_id', targetUserId)

      if (!active) return

      if (error) {
        setErrorMsg(error.message || 'Could not load following list.')
        setFollowedUsers([])
      } else {
        const list = (data || [])
          .map((row) => ({
            id: row.profiles?.id || row.following_id,
            displayName: row.profiles?.display_name || '',
            username: row.profiles?.username || '',
            avatarUrl: row.profiles?.avatar_url || '',
          }))
          .filter((u) => Boolean(u.id))
          .sort((a, b) =>
            (a.displayName || a.username || '').localeCompare(b.displayName || b.username || '')
          )
        setFollowedUsers(list)
      }
      setLoading(false)
    }

    loadFollowing()
    return () => {
      active = false
    }
  }, [targetUserId])

  return (
    <div
      className="fixed inset-0 z-[1300] isolate bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="relative z-10 bg-white w-full max-w-md max-h-[80vh] flex flex-col rounded-t-3xl sm:rounded-3xl p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-gray-100">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-gray-900 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-pink-500 shrink-0" />
              <span>Following</span>
            </h3>
            <p className="text-[11px] text-gray-500 truncate">
              Accounts {targetLabel} follows ({followedUsers.length})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-3 overflow-y-auto flex-1 space-y-2">
          {loading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-gray-500">
              <Loader2 className="w-4 h-4 animate-spin text-pink-500" />
              <span>Loading following list...</span>
            </div>
          ) : errorMsg ? (
            <p className="py-6 text-center text-xs text-red-600">{errorMsg}</p>
          ) : followedUsers.length === 0 ? (
            <p className="py-8 text-center text-xs text-gray-400">
              Not following anyone yet.
            </p>
          ) : (
            followedUsers.map((person) => {
              const title =
                person.displayName || (person.username ? `@${person.username}` : 'Scooper')
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => {
                    onClose()
                    if (onSelectUser) onSelectUser(person.id)
                  }}
                  className="w-full text-left p-2.5 rounded-2xl border border-pink-100/80 bg-pink-50/20 hover:bg-pink-50/70 transition flex items-center gap-3"
                >
                  {person.avatarUrl ? (
                    <img
                      src={person.avatarUrl}
                      alt={title}
                      className="w-10 h-10 rounded-xl object-cover border border-pink-200 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-pink-100 text-pink-600 font-extrabold text-sm flex items-center justify-center shrink-0">
                      {title[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-gray-900 truncate">{title}</p>
                    {person.username && (
                      <p className="text-[11px] text-gray-500 truncate">@{person.username}</p>
                    )}
                  </div>
                </button>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}