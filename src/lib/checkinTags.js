import { supabase } from './supabase'
import { fetchAllByIds, fetchAllRows } from './fetchAll'

export async function getCheckInTags(item) {
  if (!item?.id) return []
  const { data, error } = await supabase
    .from('check_in_tags')
    .select(
      `
      tagged_user_id,
      profiles:tagged_user_id (
        id,
        username,
        display_name,
        avatar_url
      )
    `
    )
    .eq('checkin_id', item.id)

  if (error) throw error
  return Array.isArray(data) ? data : []
}

export async function loadMutualFollowers(userId) {
  if (!userId) return []

  const { data: followsRows, error } = await fetchAllRows(() =>
    supabase
      .from('follows')
      .select('follower_id, following_id')
      .or(`follower_id.eq.${userId},following_id.eq.${userId}`)
      .order('follower_id')
      .order('following_id')
  )

  if (error) throw error

  const following = new Set()
  const followers = new Set()
  for (const row of followsRows || []) {
    if (row.follower_id === userId) following.add(row.following_id)
    if (row.following_id === userId) followers.add(row.follower_id)
  }

  const mutualIds = [...following].filter(
    (id) => followers.has(id) && id !== userId
  )
  if (mutualIds.length === 0) return []

  const { data: profiles, error: profilesErr } = await fetchAllByIds(mutualIds, (ids) =>
    supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url')
      .in('id', ids)
      .order('id')
  )

  if (profilesErr) throw profilesErr
  return profiles.sort((a, b) =>
    (a.display_name || a.username || '').localeCompare(b.display_name || b.username || '')
  )
}

export async function syncCheckInTags(checkinId, taggedUserIds) {
  if (!checkinId) return
  const uniqueIds = Array.from(new Set((taggedUserIds || []).filter(Boolean)))

  const { data: existingRows, error: readErr } = await supabase
    .from('check_in_tags')
    .select('tagged_user_id')
    .eq('checkin_id', checkinId)

  if (readErr) throw readErr

  const existingIds = new Set((existingRows || []).map((r) => r.tagged_user_id))
  const nextIds = new Set(uniqueIds)

  const toDelete = [...existingIds].filter((id) => !nextIds.has(id))
  const toInsert = [...nextIds].filter((id) => !existingIds.has(id))

  if (toDelete.length > 0) {
    const { error: delErr } = await supabase
      .from('check_in_tags')
      .delete()
      .eq('checkin_id', checkinId)
      .in('tagged_user_id', toDelete)
    if (delErr) throw delErr
  }

  if (toInsert.length > 0) {
    const { error: insErr } = await supabase.from('check_in_tags').insert(
      toInsert.map((tagged_user_id) => ({
        checkin_id: checkinId,
        tagged_user_id,
      }))
    )
    if (insErr) throw insErr
  }
}