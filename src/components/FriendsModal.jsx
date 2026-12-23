import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAll'
import { X, Search } from 'lucide-react'
import { FollowButton, PersonRow } from './PersonRow'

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
        .select('id, username, display_name, avatar_url')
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
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="sheet-title">Fellow Scoopers</h2>
            <p className="mt-0.5 text-[13px] text-muted">Following {followingIds.length}</p>
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="sheet-close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative mt-4 mb-2">
          <Search className="w-[18px] h-[18px] text-muted absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label="Search people"
            placeholder="Search by name or username"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="field pl-11 rounded-full"
          />
        </div>

        {loading ? (
          <p className="text-sm text-muted text-center py-8">Loading scoopers...</p>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-muted text-center py-8">No other users found yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {filtered.map((person) => (
              <PersonRow
                key={person.id}
                person={person}
                onSelect={() => onSelectUser && onSelectUser(person.id)}
              >
                <FollowButton
                  isFollowing={followingIds.includes(person.id)}
                  disabled={busyId === person.id}
                  onClick={() => toggleFollow(person.id)}
                />
              </PersonRow>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}