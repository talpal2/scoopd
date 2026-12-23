import { supabase } from './supabase'
import { fetchAllRows } from './fetchAll'

// What a member has read and cleared, stored in public.notification_marks so
// all their devices agree. Each row is one notification id. This row instead
// holds the time up to which all follows, reactions, comments, and tags are done.
export const EVERYTHING_ID = 'everything'

/** Resolves to a Map of notification id to row, or null if it could not load. */
export async function loadNotificationMarks(userId) {
  const { data, error } = await fetchAllRows(() =>
    supabase
      .from('notification_marks')
      .select('notification_id, read_at, cleared_at, badge')
      .eq('user_id', userId)
      .order('notification_id')
  )
  if (error) return null
  return new Map(data.map((row) => [row.notification_id, row]))
}

/**
 * Saves marks as `{ id, readAt, clearedAt, badge }`. The database keeps the
 * latest times and never empties a value, so leaving one out is safe.
 */
export async function saveNotificationMarks(userId, marks) {
  if (marks.length === 0) return { error: null }
  return supabase.from('notification_marks').upsert(
    marks.map((mark) => ({
      user_id: userId,
      notification_id: mark.id,
      read_at: mark.readAt || null,
      cleared_at: mark.clearedAt || null,
      badge: mark.badge || null,
    })),
    { onConflict: 'user_id,notification_id' }
  )
}

/** Removes single follow, reaction, comment, and tag marks once the 'everything' time covers them. */
export async function deleteCoveredMarks(userId) {
  await supabase
    .from('notification_marks')
    .delete()
    .eq('user_id', userId)
    .neq('notification_id', EVERYTHING_ID)
    .not('notification_id', 'like', 'badge-%')
}
