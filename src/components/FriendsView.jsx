import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAll'
import { readSavedCopy, writeSavedCopy } from '../lib/savedCopy'
import { Search } from 'lucide-react'
import { FollowButton, PersonRow } from './PersonRow'

export default function FriendsView({
  userId,
  followingIds,
  onFollowChange,
  onSelectUser,
  refreshKey = 0,
}) {
  const [profiles, setProfiles] = useState(() => readSavedCopy(userId, 'people') || [])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(profiles.length === 0)
  const [busyId, setBusyId] = useState(null)

  useEffect(() => {
    loadProfiles()
  }, [userId, refreshKey])

  async function loadProfiles() {
    const { data } = await fetchAllRows(() =>
      supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .neq('id', userId)
        .order('username', { ascending: true })
        .order('id')
    )
    if (data) {
      setProfiles(data)
      writeSavedCopy(userId, 'people', data)
    }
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
    <section className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
        <input
          type="text"
          aria-label="Search people"
          placeholder="Search by name or username"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="field rounded-full bg-white pl-11 shadow-xs"
        />
      </div>

      <p className="px-1 text-[13px] text-muted">Following {followingIds.length}</p>

      {loading || filtered.length === 0 ? (
        <div className="rounded-3xl bg-white px-6 py-10 text-center text-sm text-muted shadow-xs">
          {loading
            ? 'Loading scoopers...'
            : profiles.length > 0
              ? 'No scoopers match that. Clear the box to see everyone.'
              : 'No other users found yet.'}
        </div>
      ) : (
        <ul className="divide-y divide-line rounded-3xl bg-white px-4 py-1 shadow-xs">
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
    </section>
  )
}
