import { useEffect, useMemo, useState } from 'react'
import { LockKeyhole, Sparkles } from 'lucide-react'
import AddBirthday from './AddBirthday'
import {
  BADGE_CATEGORIES,
  evaluateBadges,
  getBadgesWithinReach,
  getBadgeUnlockKey,
  SECRET_CATEGORY,
} from '../lib/badges'

export default function BadgesSection({
  userId,
  checkIns = [],
  followingCount = 0,
  reactionsGivenCount = 0,
  commentsGivenCount = 0,
  birthday = null,
  refreshVersion = 0,
  showGoals = false,
  unseenBadgeKeys = [],
  newBadgeKeys = [],
  onMarkBadgesSeen,
}) {
  const [selectedCategory, setSelectedCategory] = useState('All')

  const evaluated = useMemo(() => {
    void refreshVersion
    return evaluateBadges({
      checkIns,
      followingCount,
      reactionsGivenCount,
      commentsGivenCount,
      birthday,
    })
  }, [checkIns, followingCount, reactionsGivenCount, commentsGivenCount, birthday, refreshVersion])

  const unlockedBadges = useMemo(
    () => evaluated.filter((b) => b.unlocked),
    [evaluated]
  )

  const unseenSet = useMemo(
    () => new Set(Array.isArray(unseenBadgeKeys) ? unseenBadgeKeys : []),
    [unseenBadgeKeys]
  )

  const withinReach = useMemo(
    () => (showGoals ? getBadgesWithinReach(evaluated) : []),
    [showGoals, evaluated]
  )

  const lockedSecrets = useMemo(
    () =>
      showGoals ? evaluated.filter((b) => b.category === SECRET_CATEGORY && !b.unlocked) : [],
    [showGoals, evaluated]
  )
  const showSecrets = lockedSecrets.length > 0 && selectedCategory === SECRET_CATEGORY

  const filteredBadges = useMemo(() => {
    const isJustEarned = (badge) => newBadgeKeys.includes(getBadgeUnlockKey(badge))
    return unlockedBadges
      .filter((badge) => selectedCategory === 'All' || badge.category === selectedCategory)
      .sort((a, b) => isJustEarned(b) - isJustEarned(a))
  }, [unlockedBadges, selectedCategory, newBadgeKeys])

  useEffect(() => {
    if (!onMarkBadgesSeen || unseenSet.size === 0) return
    const visibleUnseenKeys = unlockedBadges
      .map((b) => getBadgeUnlockKey(b))
      .filter((key) => unseenSet.has(key))

    if (visibleUnseenKeys.length > 0) {
      onMarkBadgesSeen(visibleUnseenKeys)
    }
  }, [unlockedBadges, unseenSet, onMarkBadgesSeen])

  return (
    <div className="space-y-3 rounded-[20px] bg-white p-4 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-[17px] font-bold text-ink">Award Badges</h3>
          <p className="text-[13px] text-muted">Updates with your scoops</p>
        </div>
        <span className="mt-1 whitespace-nowrap text-[13px] tabular-nums text-muted">
          {unlockedBadges.length} unlocked
        </span>
      </div>

      {withinReach.length > 0 && (
        <div className="rounded-2xl bg-blush p-3">
          <h4 className="text-[15px] font-semibold text-ink">Within reach</h4>
          <ul className="mt-2 space-y-3">
            {withinReach.map((goal) => (
              <li key={goal.id} className="flex items-start gap-2.5">
                <span className="shrink-0 text-xl leading-6" aria-hidden="true">
                  {goal.emoji}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-[15px] font-semibold text-ink">{goal.name}</p>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-ink">
                      {goal.progress} / {goal.target}
                    </span>
                  </div>
                  <p className="text-[13px] leading-snug text-muted">{goal.description}</p>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white">
                    <div
                      className="h-full rounded-full bg-pink-500 transition-all duration-300"
                      style={{ width: `${Math.round((goal.progress / goal.target) * 100)}%` }}
                    />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {showGoals && !birthday && <AddBirthday userId={userId} />}

      {/* Category Filter Pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {['All', ...BADGE_CATEGORIES].map((cat) => {
          const active = selectedCategory === cat
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${
                active
                  ? 'bg-pink-600 text-white'
                  : 'bg-cream text-ink hover:bg-line'
              }`}
            >
              {cat}
            </button>
          )
        })}
      </div>

      {filteredBadges.length === 0 && showSecrets ? null : filteredBadges.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted">
          {unlockedBadges.length === 0
            ? 'No badges unlocked yet—log scoops, flavors, and photos to discover them!'
            : 'No unlocked badges in this category yet.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {filteredBadges.map((badge) => {
            const unlockKey = getBadgeUnlockKey(badge)
            const isNew = unseenSet.has(unlockKey) || newBadgeKeys.includes(unlockKey)

            return (
              <div
                key={`${badge.id}-${badge.tierLevel}-${badge.rawProgress}`}
                onClick={() => {
                  if (isNew && onMarkBadgesSeen) {
                    onMarkBadgesSeen([unlockKey])
                  }
                }}
                className={`rounded-2xl p-3 transition ${
                  isNew
                    ? 'bg-amber-50 ring-1 ring-amber-300'
                    : 'bg-cream'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xl leading-none shrink-0" aria-hidden="true">
                      {badge.emoji}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-[15px] font-semibold text-ink truncate">
                          {badge.name}
                        </p>
                        {isNew && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/35 border border-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-950 shrink-0">
                            <Sparkles className="w-2.5 h-2.5" />
                            New
                          </span>
                        )}
                        {badge.isTiered && (
                          <span className="text-xs text-muted shrink-0 tabular-nums">
                            {badge.isMaxTier
                              ? `Max Tier (${badge.tierLevel}/${badge.totalTiers})`
                              : `Tier ${badge.tierLevel}/${badge.totalTiers}`}
                          </span>
                        )}
                      </div>
                      <p className="text-[13px] text-muted leading-snug mt-0.5">
                        {badge.description}
                      </p>
                    </div>
                  </div>
                </div>

                {badge.isTiered && (
                  <div className="mt-2.5">
                    <div className="flex items-center justify-between text-xs text-muted mb-1">
                      <span className="truncate">
                        {badge.isMaxTier
                          ? 'All tiers completed!'
                          : `Next: ${badge.nextTierName}`}
                      </span>
                      <span className="font-semibold text-ink shrink-0 ml-2 tabular-nums">
                        {badge.isMaxTier
                          ? `${badge.rawProgress} total`
                          : `${badge.rawProgress} / ${badge.target}`}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-gray-200/80 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-pink-500 transition-all duration-300"
                        style={{ width: `${badge.barPercent}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {showSecrets && (
        <div>
          <div className="grid grid-cols-3 gap-2">
            {lockedSecrets.map((badge) => (
              <div
                key={badge.id}
                className="flex items-center justify-center gap-1.5 rounded-2xl border border-dashed border-gray-300 py-2.5 text-muted"
              >
                <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="text-[15px] font-semibold" aria-label="Secret badge">
                  ???
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-muted">Secret badges. Keep scooping to find them.</p>
        </div>
      )}
    </div>
  )
}