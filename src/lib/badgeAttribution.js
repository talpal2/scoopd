import { BIRTHDAY_BADGE_ID } from './birthday'
import { supabase } from './supabase'
import { BADGE_DEFINITIONS, getBadgeUnlockKey } from './badges'

const SOCIAL_CATEGORY = 'Social & Community Badges'

function sortChronologically(checkIns = []) {
  return [...checkIns].sort((a, b) => {
    const tA = new Date(a?.created_at || 0).getTime()
    const tB = new Date(b?.created_at || 0).getTime()
    if (tA !== tB) return tA - tB
    return String(a?.id || '').localeCompare(String(b?.id || ''))
  })
}

/**
 * Finds each scoop where a badge reached a new tier, oldest first.
 *
 * Badge progress never goes down as scoops are added, so if the tier is the same
 * at both ends of a stretch of history, nothing was earned inside it. Skipping
 * those stretches keeps this fast for someone with thousands of scoops.
 */
function findTierUnlocks(badge, ordered, birthday) {
  const evaluateFirst = (count) => {
    const result = badge.evaluate({
      checkIns: ordered.slice(0, count),
      followingCount: 0,
      reactionsGivenCount: 0,
      commentsGivenCount: 0,
      birthday,
    })
    return { ...badge, ...result }
  }
  const tierOf = (state) => (state.unlocked ? Number(state.tierLevel || 1) : 0)

  const unlocks = []
  const search = (startCount, startTier, endCount, endState) => {
    if (tierOf(endState) === startTier) return
    if (endCount - startCount === 1) {
      unlocks.push({ index: endCount - 1, state: endState })
      return
    }
    const middleCount = Math.floor((startCount + endCount) / 2)
    const middleState = evaluateFirst(middleCount)
    search(startCount, startTier, middleCount, middleState)
    search(middleCount, tierOf(middleState), endCount, endState)
  }

  if (ordered.length > 0) {
    search(0, 0, ordered.length, evaluateFirst(ordered.length))
  }
  return unlocks
}

/**
 * Computes check-in-attributed badges across a user's full check-in history.
 * Returns a Map<checkinId, Array<{ id, key, name, emoji, tierLevel, isTiered, category }>>.
 */
export function computeCheckInBadgeMap(userCheckIns = [], birthday = null) {
  const ordered = sortChronologically(userCheckIns)
  const map = new Map()

  for (const badge of BADGE_DEFINITIONS) {
    if (badge.category === SOCIAL_CATEGORY) continue

    for (const { index, state } of findTierUnlocks(badge, ordered, birthday)) {
      const checkInId = ordered[index]?.id
      if (!checkInId) continue

      const earned = map.get(checkInId) || []
      earned.push({
        id: state.id,
        key: getBadgeUnlockKey(state),
        name: state.name,
        emoji: state.emoji,
        description: state.description,
        totalTiers: state.totalTiers,
        tierLevel: Number(state.tierLevel || 1),
        isTiered: state.isTiered,
        category: state.category,
      })
      map.set(checkInId, earned)
    }
  }

  return map
}

/**
 * Automatically persists check-in-attributed badges to public.user_badges
 * over time (idempotent via unique (user_id, badge_key) upsert).
 */
export async function syncUserBadgesToSupabase(userId, userCheckIns = [], birthday = null) {
  if (!userId || !Array.isArray(userCheckIns) || userCheckIns.length === 0) {
    return { synced: 0, error: null }
  }

  const badgeMap = computeCheckInBadgeMap(userCheckIns, birthday)
  const rowsToUpsert = []

  for (const [checkInId, badges] of badgeMap.entries()) {
    for (const badge of badges) {
      rowsToUpsert.push({
        user_id: userId,
        badge_key: badge.key,
        badge_id: badge.id,
        tier_level: badge.tierLevel,
        name: badge.name,
        emoji: badge.emoji,
        category: badge.category,
        unlocked_checkin_id: checkInId,
      })
    }
  }

  if (rowsToUpsert.length === 0) {
    return { synced: 0, error: null }
  }

  const { error } = await supabase
    .from('user_badges')
    .upsert(rowsToUpsert, {
      onConflict: 'user_id,badge_key',
      ignoreDuplicates: true,
    })

  if (error) {
    return { synced: 0, error }
  }

  // Changing your birthday takes its badge off the old scoop, so put it on the new one
  const birthdayRow = rowsToUpsert.find((row) => row.badge_id === BIRTHDAY_BADGE_ID)
  if (birthdayRow) {
    const { error: birthdayError } = await supabase
      .from('user_badges')
      .update({ unlocked_checkin_id: birthdayRow.unlocked_checkin_id })
      .eq('user_id', userId)
      .eq('badge_id', BIRTHDAY_BADGE_ID)
      .is('unlocked_checkin_id', null)
    if (birthdayError) return { synced: 0, error: birthdayError }
  }

  return { synced: rowsToUpsert.length, error: null }
}