import { supabase } from './supabase'
import { fetchAllRows } from './fetchAll'

const byName = (a, b) =>
  (a.display_name || a.username || '')
    .toLowerCase()
    .localeCompare((b.display_name || b.username || '').toLowerCase())

/** People sorted the way the Following and Followers lists show them. */
export const sortPeople = (people) => [...people].sort(byName)

// The person's details come along with each follow, so there is one wait instead of two
async function loadPeople(userId, personColumn, targetColumn) {
  const { data, error } = await fetchAllRows(() =>
    supabase
      .from('follows')
      .select(
        `${personColumn}, person:profiles!follows_${personColumn}_fkey (id, username, display_name, avatar_url)`
      )
      .eq(targetColumn, userId)
      .order(personColumn)
  )
  if (error) throw error
  return sortPeople(data.map((row) => row.person).filter(Boolean))
}

/** Who someone follows and who follows them: `{ following, followers }`. Throws if either fails. */
export async function loadFollowLists(userId) {
  const [following, followers] = await Promise.all([
    loadPeople(userId, 'following_id', 'follower_id'),
    loadPeople(userId, 'follower_id', 'following_id'),
  ])
  // Fetch the pictures at the top of each list too, so they don't pop in after it opens
  for (const person of [...following.slice(0, 8), ...followers.slice(0, 8)]) {
    if (person.avatar_url) new Image().src = person.avatar_url
  }
  return { following, followers }
}
