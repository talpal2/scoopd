import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { VESSELS } from '../src/constants/iceCreamOptions'
import { computeCheckInBadgeMap } from '../src/lib/badgeAttribution'
import {
  BADGE_CATEGORIES,
  BADGE_DEFINITIONS,
  detectNewBadgeUnlocks,
  evaluateBadges,
  getBadgeAtLevel,
  getBadgesWithinReach,
  getBadgeUnlockKey,
  SECRET_CATEGORY,
} from '../src/lib/badges'
import { makeScoop } from './makeScoop'

const SOCIAL = 'Social & Community Badges'

/** `count` scoops. `getDetails(index)` says what each one is. */
const makeScoops = (count, getDetails = () => ({})) =>
  Array.from({ length: count }, (_, index) => makeScoop(getDetails(index)))

const getBadge = (id, context) => evaluateBadges(context).find((badge) => badge.id === id)
const hasBadge = (id, checkIns) => getBadge(id, { checkIns }).unlocked

/** A time on the clock where the tests run, like badges use. December 19, 2026 is a Saturday. */
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString()

// How to earn each badge: what it takes for every level, and what counts toward it.
const COUNTING_BADGES = [
  ['scoop_volume_track', [1, 10, 25, 50, 100, 175], (n) => ({ checkIns: makeScoops(n) })],
  [
    'scoopd_at_home_track',
    [1, 5, 10, 20, 45],
    (n) => ({ checkIns: makeScoops(n, () => ({ is_at_home: true })) }),
  ],
  [
    'waffle_cone_track',
    [5, 10, 25, 50],
    (n) => ({ checkIns: makeScoops(n, () => ({ vessel: 'Waffle Cone' })) }),
  ],
  ['cup_track', [5, 10, 25, 50], (n) => ({ checkIns: makeScoops(n, () => ({ vessel: 'Cup' })) })],
  [
    'sugar_cone_purist',
    [5],
    (n) => ({ checkIns: makeScoops(n, () => ({ vessel: 'Sugar Cone' })) }),
  ],
  ['cake_cone_purist', [5], (n) => ({ checkIns: makeScoops(n, () => ({ vessel: 'Cake Cone' })) })],
  ['dont_tell_mom', [5], (n) => ({ checkIns: makeScoops(n, () => ({ vessel: 'Pint' })) })],
  [
    'unique_flavors_track',
    [10, 25, 50],
    (n) => ({ checkIns: makeScoops(n, (i) => ({ flavor: `Flavor ${i}` })) }),
  ],
  [
    'combo_scoops_track',
    [5, 20],
    (n) => ({ checkIns: makeScoops(n, () => ({ flavor: 'Mint + Fudge' })) }),
  ],
  [
    'style_hopper',
    [4],
    (n) => ({
      checkIns: makeScoops(n, (i) => ({
        style: ['Gelato', 'Soft Serve', 'Custard', 'Sorbet'][i],
      })),
    }),
  ],
  [
    'tasting_note_poet',
    [15],
    (n) => ({ checkIns: makeScoops(n, () => ({ tasting_notes: ['Creamy'] })) }),
  ],
  [
    'country_explorer_track',
    [2, 5],
    (n) => ({ checkIns: makeScoops(n, (i) => ({ shop: { id: i, country: `Country ${i}` } })) }),
  ],
  [
    'city_explorer_track',
    [3, 10, 25, 50],
    (n) => ({ checkIns: makeScoops(n, (i) => ({ shop: { id: i, city: `City ${i}` } })) }),
  ],
  ['parlor_regular', [5, 10, 25, 50], (n) => ({ checkIns: makeScoops(n, () => ({ shop: { id: 'same' } })) })],
  ['local_scout', [10], (n) => ({ checkIns: makeScoops(n, (i) => ({ shop: { id: `shop-${i}` } })) })],
  ['social_circle_track', [3, 6, 10, 20, 40], (n) => ({ followingCount: n })],
  ['hype_scooper', [5, 25, 75, 150], (n) => ({ reactionsGivenCount: n })],
  ['flavor_conversationalist', [3, 15, 40, 100], (n) => ({ commentsGivenCount: n })],
  [
    'better_together',
    [5],
    (n) => ({ checkIns: makeScoops(n, () => ({ check_in_tags: [{ tagged_user_id: 'friend' }] })) }),
  ],
  [
    'frequent_flyer',
    [3],
    (n) => ({ checkIns: makeScoops(n, () => ({ vessel: 'Tasting Flight' })) }),
  ],
  ['sundae_best', [3], (n) => ({ checkIns: makeScoops(n, () => ({ vessel: 'Sundae' })) })],
  [
    'counts_as_lunch',
    [3],
    (n) => ({ checkIns: makeScoops(n, () => ({ vessel: 'Ice Cream Sandwich' })) }),
  ],
  [
    'plain_and_proud',
    [5],
    (n) => ({ checkIns: makeScoops(n, () => ({ flavor: 'French Vanilla' })) }),
  ],
  ['odd_flavor', [1], (n) => ({ checkIns: makeScoops(n, () => ({ flavor: 'Sweet Corn' })) })],
  ['creature_of_habit', [5, 10, 25, 50], (n) => ({ checkIns: makeScoops(n, () => ({ flavor: 'Mint' })) })],
  [
    'four_seasons',
    [4],
    (n) => ({
      checkIns: makeScoops(n, (i) => ({ created_at: new Date(2026, i * 3, 9).toISOString() })),
    }),
  ],
  ['double_dip', [2], (n) => ({ checkIns: makeScoops(n, (i) => ({ shop: { id: `shop-${i}` } })) })],
  [
    'scoop_photography_track',
    [5, 10, 25, 50],
    (n) => ({ checkIns: makeScoops(n, () => ({ photo_url: 'photo.jpg' })) }),
  ],
]

describe('the list of badges', () => {
  it('gives every badge its own id and a known category', () => {
    const ids = BADGE_DEFINITIONS.map((badge) => badge.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const badge of BADGE_DEFINITIONS) expect(BADGE_CATEGORIES).toContain(badge.category)
  })

  it('makes each level harder than the one before', () => {
    for (const badge of BADGE_DEFINITIONS.filter((b) => b.isTiered)) {
      const targets = badge.tiers.map((tier) => tier.target)
      expect(targets, badge.id).toEqual([...new Set(targets)].sort((a, b) => a - b))
    }
  })

  it('unlocks nothing for a new member', () => {
    expect(evaluateBadges({}).filter((badge) => badge.unlocked)).toEqual([])
  })
})

describe('badges that count things', () => {
  // Also catches a renamed id, which would make members earn the badge again
  it.each(COUNTING_BADGES)('%s unlocks at exactly %j', (id, targets, earn) => {
    targets.forEach((target, index) => {
      expect(getBadge(id, earn(target - 1)).tierLevel, `with ${target - 1}`).toBe(index)
      expect(getBadge(id, earn(target)).tierLevel, `with ${target}`).toBe(index + 1)
    })
  })

  it('shows progress toward the next level', () => {
    expect(getBadge('cup_track', COUNTING_BADGES[3][2](7))).toMatchObject({
      name: 'Kiddie Cup',
      nextTierName: 'Cup and Coming',
      progress: 7,
      target: 10,
      barPercent: 40,
    })
  })
})

describe('what counts toward a badge', () => {
  it('counts a flavor once, however it is capitalized', () => {
    const checkIns = makeScoops(10, (i) => ({ flavor: i % 2 ? 'Vanilla' : 'vanilla ' }))
    expect(getBadge('unique_flavors_track', { checkIns }).rawProgress).toBe(1)
  })

  it('counts every flavor rated separately in one scoop', () => {
    const checkIns = [makeScoop({ separately: { Mint: 4, Fudge: 5, Vanilla: 3 } })]
    expect(getBadge('unique_flavors_track', { checkIns }).rawProgress).toBe(3)
    expect(getBadge('combo_scoops_track', { checkIns }).rawProgress).toBe(0)
  })

  it('counts Hard Scoop and Traditional Scoop as one style', () => {
    const checkIns = [makeScoop({ style: 'Hard Scoop' }), makeScoop({ style: 'Traditional Scoop' })]
    expect(getBadge('style_hopper', { checkIns }).rawProgress).toBe(1)
  })

  it('leaves scoops at home out of the travel badges', () => {
    const checkIns = makeScoops(5, (i) => ({
      is_at_home: true,
      shop: { id: i, city: `City ${i}`, country: `Country ${i}` },
    }))
    expect(getBadge('city_explorer_track', { checkIns }).rawProgress).toBe(0)
    expect(getBadge('country_explorer_track', { checkIns }).rawProgress).toBe(0)
  })

  it('counts each cone or cup only toward its own badge', () => {
    const badges = evaluateBadges({ checkIns: VESSELS.map((vessel) => makeScoop({ vessel })) })
    for (const badge of badges.filter((b) => b.category === 'Vessel & Cone Badges')) {
      expect(badge.rawProgress, badge.id).toBe(1)
    }
  })

  it('treats branches of a chain as one shop', () => {
    const checkIns = makeScoops(5, (i) => ({ shop: { id: `branch-${i}`, parent_maker_id: 'chain' } }))
    expect(getBadge('parlor_regular', { checkIns }).unlocked).toBe(true)
    expect(getBadge('local_scout', { checkIns }).rawProgress).toBe(1)
  })
})

describe('badges with their own rule', () => {
  it('No-Skip Critic needs a 5.0 and a 1.0 or lower', () => {
    const rated = (...ratings) => ratings.map((rating) => makeScoop({ rating }))
    expect(hasBadge('no_skip_critic', rated(5, 1.5))).toBe(false)
    expect(hasBadge('no_skip_critic', rated(4.5, 1))).toBe(false)
    expect(hasBadge('no_skip_critic', rated(5, 1))).toBe(true)
    expect(hasBadge('no_skip_critic', rated(0, 5))).toBe(true)
  })

  it('No-Skip Critic needs them on different scoops, but counts flavors rated separately', () => {
    const both = makeScoop({ separately: { Mint: 5, Fudge: 1 } })
    expect(getBadge('no_skip_critic', { checkIns: [both] })).toMatchObject({
      unlocked: false,
      progress: 1,
    })
    expect(hasBadge('no_skip_critic', [both, makeScoop({ rating: 5 })])).toBe(true)
    expect(
      hasBadge('no_skip_critic', [
        makeScoop({ separately: { Mint: 5, Fudge: 3 } }),
        makeScoop({ separately: { Mint: 1, Fudge: 3 } }),
      ])
    ).toBe(true)
  })

  it('Brrr-ave is for December, January and February', () => {
    const earned = Array.from({ length: 12 }, (_, month) => month).filter((month) =>
      hasBadge('winter_scoop', [makeScoop({ created_at: new Date(2026, month, 9).toISOString() })])
    )
    expect(earned).toEqual([0, 1, 11])
  })

  it('Double Dip needs two different shops on the same day', () => {
    const visit = (id, day, details) =>
      makeScoop({ shop: { id }, created_at: at(day, 14), ...details })
    expect(hasBadge('double_dip', [visit('a', 16), visit('a', 16)])).toBe(false)
    expect(hasBadge('double_dip', [visit('a', 16), visit('b', 17)])).toBe(false)
    expect(hasBadge('double_dip', [visit('a', 16), visit('b', 16, { is_at_home: true })])).toBe(false)
  })

  it('Perfect Harmony needs a combo rated 4.5 or higher', () => {
    expect(hasBadge('perfect_harmony', [makeScoop({ flavor: 'Mint + Fudge', rating: 4 })])).toBe(false)
    expect(hasBadge('perfect_harmony', [makeScoop({ flavor: 'Mint', rating: 5 })])).toBe(false)
    expect(hasBadge('perfect_harmony', [makeScoop({ flavor: 'Mint + Fudge', rating: 4.5 })])).toBe(true)
  })

  it.each([
    ['morning_brain_freeze', [10, 59], [11, 0]],
    ['lunch_dessert', [11, 0], [10, 59]],
    ['lunch_dessert', [15, 59], [16, 0]],
    ['late_night_craving', [21, 0], [20, 59]],
  ])('%s is earned at %j but not at %j', (id, inTime, outOfTime) => {
    expect(hasBadge(id, [makeScoop({ created_at: at(16, ...inTime) })])).toBe(true)
    expect(hasBadge(id, [makeScoop({ created_at: at(16, ...outOfTime) })])).toBe(false)
  })

  it('Weekend Indulgence needs Saturday and Sunday of the same weekend', () => {
    const onDays = (...days) => days.map((day) => makeScoop({ created_at: at(day, 14) }))
    expect(hasBadge('weekend_indulgence', onDays(19, 20))).toBe(true)
    expect(hasBadge('weekend_indulgence', onDays(13, 19))).toBe(false)
    expect(hasBadge('weekend_indulgence', onDays(18, 19))).toBe(false)
  })
})

describe('badges within reach', () => {
  // A day with no holiday coming up
  beforeEach(() => vi.useFakeTimers({ now: new Date(2027, 5, 1) }))
  afterEach(() => vi.useRealTimers())

  it('picks different kinds, closest first, and never gives away a secret', () => {
    const badges = evaluateBadges({ checkIns: makeScoops(9, () => ({ vessel: 'Cup' })) })
    const goals = getBadgesWithinReach(badges)
    const categoryOf = (goal) => badges.find((badge) => badge.id === goal.id).category
    expect(goals[0]).toMatchObject({ name: 'Sundae Regular', progress: 9, target: 10 })
    expect(new Set(goals.map(categoryOf)).size).toBe(3)

    const everything = getBadgesWithinReach(evaluateBadges({}), 100)
    expect(everything.map((goal) => goal.id)).not.toContain('no_skip_critic')
    for (const badge of BADGE_DEFINITIONS.filter((b) => b.category === SECRET_CATEGORY)) {
      expect(everything.map((goal) => goal.id)).not.toContain(badge.id)
    }
  })
})

describe('the new badge message', () => {
  const withScoops = (count) => evaluateBadges({ checkIns: makeScoops(count) })
  const getNewKeys = (...args) => detectNewBadgeUnlocks(...args).map(getBadgeUnlockKey)

  it('shows a badge once, when it is earned', () => {
    expect(getNewKeys(withScoops(0), withScoops(1))).toContain('scoop_volume_track:tier:1')
    expect(getNewKeys(withScoops(1), withScoops(2))).not.toContain('scoop_volume_track:tier:1')
  })

  it('shows again for the next level', () => {
    expect(getNewKeys(withScoops(9), withScoops(10))).toContain('scoop_volume_track:tier:2')
  })

  it('skips badges the member has already seen', () => {
    const seen = new Set(['scoop_volume_track:tier:2'])
    expect(getNewKeys(withScoops(9), withScoops(10), seen)).not.toContain('scoop_volume_track:tier:2')
  })
})

describe('the scoop a badge is shown on', () => {
  // A made-up member with a bit of everything
  const history = makeScoops(180, (i) => ({
    created_at: new Date(2026, 0, 1 + i, (i * 5) % 24).toISOString(),
    flavor: i % 7 ? `Flavor ${i % 60}` : 'Mint + Fudge',
    style: ['Gelato', 'Soft Serve', 'Custard', 'Sorbet', 'Milkshake'][i % 5],
    vessel: ['Waffle Cone', 'Cup', 'Sugar Cone', 'Cake Cone', 'Pint'][i % 5],
    rating: (i % 11) / 2,
    is_at_home: i % 4 === 0,
    photo_url: i % 3 ? null : 'photo.jpg',
    tasting_notes: i % 6 ? [] : ['Creamy'],
    shop: { id: i % 20, city: `City ${i % 70}`, country: `Country ${i % 6}` },
  }))

  // What each badge's level is after the first scoop, the second, and so on.
  // Social badges don't come from scoops.
  const levelsOverTime = BADGE_DEFINITIONS.filter((badge) => badge.category !== SOCIAL).map(
    (badge) => ({
      badge,
      levels: history.map(
        (_, i) => badge.evaluate({ checkIns: history.slice(0, i + 1) }).tierLevel
      ),
    })
  )

  it('never takes a badge away when another scoop is logged', () => {
    for (const { badge, levels } of levelsOverTime) {
      expect(levels, badge.id).toEqual([...levels].sort((a, b) => a - b))
    }
  })

  it('is the scoop that earned it, whatever order the scoops arrive in', () => {
    const expected = levelsOverTime.flatMap(({ badge, levels }) =>
      levels.flatMap((level, i) =>
        level > (levels[i - 1] ?? 0) ? [`${history[i].id} ${badge.id} ${level}`] : []
      )
    )
    const shown = [...computeCheckInBadgeMap([...history].reverse())].flatMap(([scoopId, badges]) =>
      badges.map((badge) => `${scoopId} ${badge.id} ${badge.tierLevel}`)
    )
    expect(shown.sort()).toEqual(expected.sort())
  })
})

describe('Badges on other members’ scoops', () => {
  it('say what the level they earned takes', () => {
    expect(getBadgeAtLevel('scoop_volume_track', 1).description).toBe('Log your very first check-in')
    expect(getBadgeAtLevel('scoop_volume_track', 3).description).toBe('Log 25 scoops')
    expect(getBadgeAtLevel('cake_cone_purist', 1).description).toBe('Log 5 scoops in a cake cone')
  })

  it('have wording for every badge and level', () => {
    for (const badge of BADGE_DEFINITIONS) {
      for (let level = 1; level <= badge.totalTiers; level += 1) {
        const { name, description, emoji } = getBadgeAtLevel(badge.id, level)
        expect(name && description && emoji, `${badge.id} ${level}`).toBeTruthy()
      }
    }
  })

  it('fall back to what was saved when the badge is gone', () => {
    expect(getBadgeAtLevel('no_such_badge', 1)).toBeNull()
  })
})
