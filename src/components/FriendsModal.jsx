import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAll'
import { X, Search, UserPlus, UserCheck } from 'lucide-react'

export default function FriendsModal({
  userId,
  followingIds,
  onFollowChange,
  onSelectUser,
  onClose,
}) {
  const [profiles, setProfiles] = useState([])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState(null)

  useEffect(() => {
    loadProfiles()
  }, [userId])

  async function loadProfiles() {
    setLoading(true)
    const { data } = await fetchAllRows(() =>
      supabase
        .from('profiles')
        .select('id, username, display_name')
        .neq('id', userId)
        .order('username', { ascending: true })
        .order('id')
    )
    if (data) setProfiles(data)
    setLoading(false)
  }

  async function toggleFollow(targetId) {
    setBusyId(targetId)
    const isFollowing = followingIds.includes(targetId)

    if (isFollowing) {
      const { error } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', userId)
        .eq('following_id', targetId)
      if (!error) onFollowChange()
    } else {
      const { error } = await supabase
        .from('follows')
        .insert({ follower_id: userId, following_id: targetId })
      if (!error) onFollowChange()
    }
    setBusyId(null)
  }

  const filtered = profiles.filter((p) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    return (
      (p.username || '').toLowerCase().includes(q) ||
      (p.display_name || '').toLowerCase().includes(q)
    )
  })

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 shadow-xl">
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div>
            <h2 className="text-lg font-extrabold text-gray-900">Fellow Scoopers</h2>
            <p className="text-xs text-gray-500">Following {followingIds.length}</p>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative mt-3.5 mb-4">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by username or name..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400"
          />
        </div>

        {loading ? (
          <p className="text-sm text-gray-400 text-center py-8">Loading scoopers...</p>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-8">No other users found yet.</p>
        ) : (
          <ul className="space-y-2">
            {filtered.map((person) => {
              const isFollowing = followingIds.includes(person.id)
              return (
                <li
                  key={person.id}
                  className="flex items-center justify-between p-3 rounded-2xl border border-gray-100 bg-amber-50/30"
                >
                  <button
                    type="button"
                    onClick={() => onSelectUser && onSelectUser(person.id)}
                    className="text-left group focus:outline-none"
                  >
                    <p className="text-sm font-bold text-gray-900 group-hover:text-pink-600 group-hover:underline">
                      {person.display_name || person.username}
                    </p>
                    <p className="text-xs text-gray-500">@{person.username}</p>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === person.id}
                    onClick={() => toggleFollow(person.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                      isFollowing
                        ? 'bg-pink-100 text-pink-700 hover:bg-pink-200'
                        : 'bg-pink-500 text-white hover:bg-pink-600'
                    }`}
                  >
                    {isFollowing ? (
                      <>
                        <UserCheck className="w-3.5 h-3.5" /> Following
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5" /> Follow
                      </>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}