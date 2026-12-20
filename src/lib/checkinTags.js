import { supabase } from './supabase'

/**
 * Returns profiles that have a mutual follow relationship with `userId`.
 * Enforces: following(userId) ∩ followers(userId), excluding self.
 */
export async function fetchMutualFollowProfiles(userId) {
  if (!userId) return []

  const [followingRes, followersRes] = await Promise.all([
    supabase.from('follows').select('following_id').eq('follower_id', userId),
    supabase.from('follows').select('follower_id').eq('following_id', userId),
  ])

  if (followingRes.error || followersRes.error) {
    return []
  }

  const followingSet = new Set(
    (followingRes.data || []).map((r) => r.following_id).filter(Boolean)
  )
  const mutualIds = (followersRes.data || [])
    .map((r) => r.follower_id)
    .filter((id) => id && id !== userId && followingSet.has(id))

  if (mutualIds.length === 0) return []

  const { data: profiles, error } = await supabase
    .from('profiles')
    .select('id, username, display_name, avatar_url')
    .in('id', mutualIds)
    .order('username', { ascending: true })

  if (error || !Array.isArray(profiles)) return []
  return profiles
}

/**
 * Extracts normalized tag entries from a check_in row returned by CHECK_IN_SELECT.
 */
export function getCheckInTags(checkIn) {
  const rows = Array.isArray(checkIn?.check_in_tags) ? checkIn.check_in_tags : []
  return rows
    .filter((row) => row?.tagged_user_id)
    .map((row) => ({
      id: row.tagged_user_id,
      username: row.profiles?.username || 'scooper',
      display_name: row.profiles?.display_name || '',
      avatar_url: row.profiles?.avatar_url || null,
    }))
}

/**
 * Syncs `check_in_tags` for a check-in owned by `userId`.
 * Computes diff against existing rows so edits only add/remove what changed.
 */
export async function syncCheckInTags({ checkInId, userId, nextTaggedUserIds = [] }) {
  if (!checkInId || !userId) return

  const nextSet = new Set(
    (Array.isArray(nextTaggedUserIds) ? nextTaggedUserIds : []).filter(
      (id) => id && id !== userId
    )
  )

  const { data: existingRows, error: fetchError } = await supabase
    .from('check_in_tags')
    .select('tagged_user_id')
    .eq('checkin_id', checkInId)

  if (fetchError) throw fetchError

  const existingSet = new Set(
    (existingRows || []).map((r) => r.tagged_user_id).filter(Boolean)
  )

  const toAdd = Array.from(nextSet).filter((id) => !existingSet.has(id))
  const toRemove = Array.from(existingSet).filter((id) => !nextSet.has(id))

  if (toRemove.length > 0) {
    const { error: delError } = await supabase
      .from('check_in_tags')
      .delete()
      .eq('checkin_id', checkInId)
      .in('tagged_user_id', toRemove)
    if (delError) throw delError
  }

  if (toAdd.length > 0) {
    const payload = toAdd.map((tagged_user_id) => ({
      checkin_id: checkInId,
      tagged_user_id,
    }))
    const { error: insError } = await supabase
      .from('check_in_tags')
      .insert(payload)
    if (insError) throw insError
  }
}