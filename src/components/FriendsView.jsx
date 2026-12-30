import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAll'
import { readSavedCopy, writeSavedCopy } from '../lib/savedCopy'
import { CREATOR_ID } from '../constants/creator'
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
  // Opens on Following, or on Everyone for someone who has yet to follow a friend.
  // Everyone starts out following the creator, so that alone doesn't count.
  const [tab, setTab] = useState(() =>
    followingIds.some((id) => id !== CREATOR_ID) ? 'following' : 'all'
  )
  // Someone you unfollow stays in Following until you switch, in case it was a slip
  const [unfollowedHere, setUnfollowedHere] = useState([])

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
      if (!error) {
        setUnfollowedHere((prev) => [...prev, targetId])
        onFollowChange()
      }
    } else {
      const { error } = await supabase
        .from('follows')
        .insert({ follower_id: userId, following_id: targetId })
      if (!error) onFollowChange()
    }
    setBusyId(null)
  }

  function openTab(nextTab) {
    if (nextTab === tab) return
    setUnfollowedHere([])
    setTab(nextTab)
  }

  const matches = profiles.filter((p) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    return (
      (p.username || '').toLowerCase().includes(q) ||
      (p.display_name || '').toLowerCase().includes(q)
    )
  })
  const listed =
    tab === 'all'
      ? matches
      : matches.filter((p) => followingIds.includes(p.id) || unfollowedHere.includes(p.id))

  const tabs = [
    { id: 'following', label: `Following ${followingIds.length}` },
    { id: 'all', label: 'Everyone' },
  ]

  let emptyText = 'No other users found yet.'
  if (loading) emptyText = 'Loading scoopers...'
  else if (tab === 'following' && matches.length > 0) {
    emptyText = query.trim()
      ? "You're not following anyone who matches that."
      : "You're not following anyone yet."
  } else if (profiles.length > 0) emptyText = 'No scoopers match that. Try another name.'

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

      <div className="flex gap-1">
        {tabs.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => openTab(id)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              tab === id ? 'bg-[#4a1530] text-white' : 'text-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading || listed.length === 0 ? (
        <div className="rounded-3xl bg-white px-6 py-10 text-center text-sm text-muted shadow-xs">
          <p>{emptyText}</p>
          {!loading && tab === 'following' && matches.length > 0 && (
            <button
              type="button"
              onClick={() => openTab('all')}
              className="mt-3 rounded-full bg-pink-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-pink-700"
            >
              {query.trim() ? 'Search everyone' : 'See everyone'}
            </button>
          )}
        </div>
      ) : (
        <ul
          key={tab}
          className="screen-in divide-y divide-line rounded-3xl bg-white px-4 py-1 shadow-xs"
        >
          {listed.map((person) => (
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
