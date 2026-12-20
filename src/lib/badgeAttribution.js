import { supabase } from './supabase'
import { evaluateBadges, getBadgeUnlockKey } from './badges'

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
 * Computes check-in-attributed badges across a user's full check-in history.
 * Returns a Map<checkinId, Array<{ id, key, name, emoji, tierLevel, isTiered, category }>>.
 */
export function computeCheckInBadgeMap(userCheckIns = []) {
  const ordered = sortChronologically(userCheckIns)
  const seenKeys = new Set()
  const highestTierById = new Map()
  const map = new Map()

  for (let i = 0; i < ordered.length; i += 1) {
    const current = ordered[i]
    const prefix = ordered.slice(0, i + 1)

    const evaluated = evaluateBadges({
      checkIns: prefix,
      followingCount: 0,
      reactionsGivenCount: 0,
      commentsGivenCount: 0,
    })

    const newlyEarned = []

    for (const badge of evaluated) {
      if (!badge.unlocked || badge.category === SOCIAL_CATEGORY) continue

      const unlockKey = getBadgeUnlockKey(badge)
      const prevTier = highestTierById.get(badge.id) || 0
      const nextTier = Number(badge.tierLevel || 1)

      if (!seenKeys.has(unlockKey) && nextTier > prevTier) {
        seenKeys.add(unlockKey)
        highestTierById.set(badge.id, nextTier)
        newlyEarned.push({
          id: badge.id,
          key: unlockKey,
          name: badge.name,
          emoji: badge.emoji,
	  description: badge.description,
	  totalTiers: badge.totalTiers,
          tierLevel: nextTier,
          isTiered: badge.isTiered,
          category: badge.category,
        })
      }
    }

    if (newlyEarned.length > 0 && current?.id) {
      map.set(current.id, newlyEarned)
    }
  }

  return map
}

/**
 * Automatically persists check-in-attributed badges to public.user_badges
 * over time (idempotent via unique (user_id, badge_key) upsert).
 */
export async function syncUserBadgesToSupabase(userId, userCheckIns = []) {
  if (!userId || !Array.isArray(userCheckIns) || userCheckIns.length === 0) {
    return { synced: 0, error: null }
  }

  const badgeMap = computeCheckInBadgeMap(userCheckIns)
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

  return { synced: rowsToUpsert.length, error: null }
}