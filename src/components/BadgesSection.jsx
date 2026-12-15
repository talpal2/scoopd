import { useEffect, useMemo, useState } from 'react'
import { Award, Sparkles } from 'lucide-react'
import {
  BADGE_CATEGORIES,
  evaluateBadges,
  getBadgeUnlockKey,
} from '../lib/badges'

export default function BadgesSection({
  checkIns = [],
  followingCount = 0,
  reactionsGivenCount = 0,
  commentsGivenCount = 0,
  refreshVersion = 0,
  unseenBadgeKeys = [],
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
    })
  }, [checkIns, followingCount, reactionsGivenCount, commentsGivenCount, refreshVersion])

  const unlockedBadges = useMemo(
    () => evaluated.filter((b) => b.unlocked),
    [evaluated]
  )

  const unseenSet = useMemo(
    () => new Set(Array.isArray(unseenBadgeKeys) ? unseenBadgeKeys : []),
    [unseenBadgeKeys]
  )

  const filteredBadges = useMemo(() => {
    return unlockedBadges.filter(
      (badge) => selectedCategory === 'All' || badge.category === selectedCategory
    )
  }, [unlockedBadges, selectedCategory])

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
    <div className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs space-y-3">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Award className="w-4 h-4 text-pink-600 shrink-0" />
            <h3 className="text-sm font-extrabold text-gray-900 truncate">Award Badges</h3>
          </div>
          <span className="rounded-full bg-pink-100 px-2.5 py-0.5 text-[11px] font-bold text-pink-700 tabular-nums whitespace-nowrap shrink-0">
            {unlockedBadges.length} Unlocked
          </span>
        </div>
        <p className="text-[11px] font-medium text-gray-400 pl-6">
          Updates with your scoops
        </p>
      </div>

      {/* Category Filter Pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {['All', ...BADGE_CATEGORIES].map((cat) => {
          const active = selectedCategory === cat
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                active
                  ? 'bg-pink-500 text-white'
                  : 'bg-amber-50/80 text-gray-600 border border-pink-100 hover:bg-pink-50'
              }`}
            >
              {cat}
            </button>
          )
        })}
      </div>

      {filteredBadges.length === 0 ? (
        <p className="py-4 text-center text-xs text-gray-400">
          {unlockedBadges.length === 0
            ? 'No badges unlocked yet—log scoops, flavors, and photos to discover them!'
            : 'No unlocked badges in this category yet.'}
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {filteredBadges.map((badge) => {
            const unlockKey = getBadgeUnlockKey(badge)
            const isNew = unseenSet.has(unlockKey)

            return (
              <div
                key={`${badge.id}-${badge.tierLevel}-${badge.rawProgress}`}
                onClick={() => {
                  if (isNew && onMarkBadgesSeen) {
                    onMarkBadgesSeen([unlockKey])
                  }
                }}
                className={`rounded-xl border p-3 transition ${
                  isNew
                    ? 'border-amber-300 bg-gradient-to-br from-amber-50/90 via-pink-50/70 to-white ring-1 ring-amber-300/70'
                    : 'border-pink-200 bg-gradient-to-br from-pink-50/70 via-white to-amber-50/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xl leading-none shrink-0" aria-hidden="true">
                      {badge.emoji}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-xs font-extrabold text-gray-900 truncate">
                          {badge.name}
                        </p>
                        {isNew && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/35 border border-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-950 shrink-0">
                            <Sparkles className="w-2.5 h-2.5" />
                            New
                          </span>
                        )}
                        {badge.isTiered && (
                          <span className="rounded-full bg-pink-100 px-1.5 py-0.5 text-[10px] font-extrabold text-pink-700 shrink-0 tabular-nums">
                            {badge.isMaxTier
                              ? `Max Tier (${badge.tierLevel}/${badge.totalTiers})`
                              : `Tier ${badge.tierLevel}/${badge.totalTiers}`}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-gray-500 leading-snug mt-0.5">
                        {badge.description}
                      </p>
                    </div>
                  </div>
                </div>

                {badge.isTiered && (
                  <div className="mt-2.5">
                    <div className="flex items-center justify-between text-[10px] font-bold text-gray-500 mb-1">
                      <span className="truncate">
                        {badge.isMaxTier
                          ? 'All tiers completed!'
                          : `Next: ${badge.nextTierName}`}
                      </span>
                      <span className="text-pink-600 shrink-0 ml-2 tabular-nums">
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
    </div>
  )
}