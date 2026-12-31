import { BIRTHDAY_BADGE_ID, isBirthdayOn } from './birthday'
import { getCheckInStyles, getFlavorSummary } from './flavorBreakdown'
import { getFlavorNames, isOddFlavor, isPlainVanilla } from './flavorKinds'
import { HOLIDAYS, isSoon } from './holidays'
import { getScoopDate, isScoopTimeKnown } from './scoopDate'

// Shown as "???" until they are earned
export const SECRET_CATEGORY = 'Secret Scoops'

const HOLIDAY_CATEGORY = 'Holidays'

export const BADGE_CATEGORIES = [
  'Scoop Volume Milestones',
  "Scoop'd at Home",
  'Vessel & Cone Badges',
  'Flavor & Combo Creativity',
  'Travel, Cities & Countries',
  'Seasons & Outings',
  HOLIDAY_CATEGORY,
  'Social & Community Badges',
  SECRET_CATEGORY,
  'Photos',
]

function normalizeStr(val) {
  return String(val || '').trim().toLowerCase()
}

function getMakerGroupKey(checkIn) {
  const maker = checkIn?.flavors?.makers
  if (!maker) return ''
  return maker.parent_maker_id || maker.id || normalizeStr(maker.name)
}

function isAtHomeCheckIn(checkIn) {
  if (!checkIn) return false
  if (typeof checkIn.is_at_home === 'boolean') {
    return checkIn.is_at_home
  }
  const label = normalizeStr(checkIn.location_label)
  return label === "scoop'd at home!" || label === "scoop'd at home"
}

function getVesselText(checkIn) {
  return normalizeStr(checkIn?.vessel || '')
}

function getFlavorBreakdownItems(checkIn) {
  const breakdown = checkIn?.flavor_breakdown
  const items = Array.isArray(breakdown?.items) ? breakdown.items : []
  if (breakdown && items.length > 0) {
    return {
      mode: breakdown.mode || 'single',
      items,
    }
  }

  const fallbackName = String(checkIn?.flavors?.name || '').trim()
  const isPlusCombo = fallbackName.includes(' + ')
  return {
    mode: isPlusCombo ? 'combo' : 'single',
    items: fallbackName
      ? [
          {
            name: fallbackName,
            base_style: checkIn?.flavors?.base_style || '',
            rating: Number(checkIn?.rating ?? 0),
          },
        ]
      : [],
  }
}

function isComboScoop(checkIn) {
  const { mode, items } = getFlavorBreakdownItems(checkIn)
  if (mode === 'combo') return true
  if (mode === 'individual') return false
  return String(checkIn?.flavors?.name || '').includes(' + ')
}

function getComboRating(checkIn) {
  const { mode, items } = getFlavorBreakdownItems(checkIn)
  if (mode === 'combo' && typeof items[0]?.rating === 'number') {
    return Number(items[0].rating)
  }
  return Number(checkIn?.rating ?? 0)
}

function hasPhoto(checkIn) {
  return Boolean(checkIn?.photo_url)
}

function hasTastingNotes(checkIn) {
  return Array.isArray(checkIn?.tasting_notes) && checkIn.tasting_notes.length > 0
}

function getLocalHourAndDay(checkIn) {
  const d = getScoopDate(checkIn)
  if (!d) return null
  return {
    date: d,
    // NaN is neither early nor late, so a scoop without its time earns no time badge
    hour: isScoopTimeKnown(checkIn) ? d.getHours() : NaN,
    day: d.getDay(),
  }
}

function hasSaturdayAndSundaySameWeekend(checkIns) {
  const satDays = new Set()
  const sunDays = new Set()

  for (const item of checkIns) {
    const info = getLocalHourAndDay(item)
    if (!info) continue

    if (info.day === 6) {
      const satMidnight = new Date(
        info.date.getFullYear(),
        info.date.getMonth(),
        info.date.getDate()
      )
      satDays.add(satMidnight.getTime())
    } else if (info.day === 0) {
      const priorSat = new Date(
        info.date.getFullYear(),
        info.date.getMonth(),
        info.date.getDate() - 1
      )
      sunDays.add(priorSat.getTime())
    }
  }

  for (const satTs of satDays) {
    if (sunDays.has(satTs)) return true
  }
  return false
}

function countByPredicate(checkIns, predicate) {
  return checkIns.reduce((acc, item) => acc + (predicate(item) ? 1 : 0), 0)
}

function countUnique(checkIns, extractor) {
  const set = new Set()
  for (const item of checkIns) {
    const val = extractor(item)
    if (val) set.add(val)
  }
  return set.size
}

function countUniqueFlavors(checkIns) {
  const uniqueNames = new Set()

  for (const item of checkIns) {
    const { mode, items } = getFlavorBreakdownItems(item)
    if (mode === 'individual' && items.length > 0) {
      for (const entry of items) {
        const norm = normalizeStr(entry?.name)
        if (norm) uniqueNames.add(norm)
      }
    } else {
      const norm = normalizeStr(items[0]?.name || item?.flavors?.name)
      if (norm) uniqueNames.add(norm)
    }
  }

  return uniqueNames.size
}

function maxVisitsToSameMaker(checkIns) {
  const counts = new Map()
  for (const item of checkIns) {
    const makerKey = getMakerGroupKey(item)
    if (!makerKey) continue
    counts.set(makerKey, (counts.get(makerKey) || 0) + 1)
  }
  let max = 0
  for (const c of counts.values()) {
    if (c > max) max = c
  }
  return max
}

// Winter is 0, spring 1, summer 2 and fall 3. December counts with January and February.
const getSeason = (date) => Math.floor(((date.getMonth() + 1) % 12) / 3)
const WINTER = 0

function countSeasons(checkIns) {
  const seasons = checkIns.map(getLocalHourAndDay).filter(Boolean).map(({ date }) => getSeason(date))
  return new Set(seasons).size
}

function maxShopsInOneDay(checkIns) {
  const shopsByDay = new Map()
  for (const item of checkIns) {
    const info = getLocalHourAndDay(item)
    const maker = item?.flavors?.makers
    // Two branches of a chain are two shops here, so this doesn't use getMakerGroupKey
    const shop = maker?.id || normalizeStr(maker?.name)
    if (!info || !shop || isAtHomeCheckIn(item)) continue

    const day = info.date.toDateString()
    if (!shopsByDay.has(day)) shopsByDay.set(day, new Set())
    shopsByDay.get(day).add(shop)
  }
  return Math.max(0, ...[...shopsByDay.values()].map((shops) => shops.size))
}

function maxTimesSameFlavor(checkIns) {
  const counts = new Map()
  for (const name of checkIns.flatMap(getFlavorNames)) {
    counts.set(name, (counts.get(name) || 0) + 1)
  }
  return Math.max(0, ...counts.values())
}

function hasTaggedFriends(checkIn) {
  return Array.isArray(checkIn?.check_in_tags) && checkIn.check_in_tags.length > 0
}

function makeTieredBadge({ id, category, getCurrent, tiers, canSuggest }) {
  return {
    id,
    category,
    canSuggest,
    isTiered: true,
    tiers,
    totalTiers: tiers.length,
    evaluate: (ctx) => {
      const rawProgress = Number(getCurrent(ctx) || 0)
      let highestUnlockedIdx = -1

      for (let i = 0; i < tiers.length; i += 1) {
        if (rawProgress >= tiers[i].target) {
          highestUnlockedIdx = i
        } else {
          break
        }
      }

      const unlocked = highestUnlockedIdx >= 0
      const isMaxTier = highestUnlockedIdx === tiers.length - 1
      const activeTier =
        highestUnlockedIdx >= 0 ? tiers[highestUnlockedIdx] : tiers[0]
      const nextTier = !isMaxTier ? tiers[highestUnlockedIdx + 1] : null

      const prevTarget = highestUnlockedIdx >= 0 ? tiers[highestUnlockedIdx].target : 0
      const goalTarget = nextTier ? nextTier.target : tiers[tiers.length - 1].target

      let barPercent = 0
      if (isMaxTier) {
        barPercent = 100
      } else if (nextTier) {
        const span = Math.max(1, goalTarget - prevTarget)
        const currentInSpan = Math.max(0, rawProgress - prevTarget)
        barPercent = Math.min(100, Math.round((currentInSpan / span) * 100))
      }

      return {
        unlocked,
        isMaxTier,
        tierLevel: highestUnlockedIdx + 1,
        totalTiers: tiers.length,
        name: activeTier.name,
        description: activeTier.description,
        emoji: activeTier.emoji,
        nextTierName: nextTier ? nextTier.name : null,
        nextTierTarget: nextTier ? nextTier.target : null,
        nextTier,
        rawProgress,
        progress: Math.min(rawProgress, goalTarget),
        target: goalTarget,
        barPercent,
      }
    },
  }
}

function makeStandaloneBadge({
  id,
  name,
  description,
  category,
  emoji,
  target,
  getCurrent,
  canSuggest,
}) {
  return {
    id,
    name,
    description,
    category,
    emoji,
    canSuggest,
    isTiered: false,
    target,
    totalTiers: 1,
    evaluate: (ctx) => {
      const rawProgress = Number(getCurrent(ctx) || 0)
      const unlocked = rawProgress >= target
      const clampedProgress = Math.min(rawProgress, target)
      return {
        unlocked,
        isMaxTier: unlocked,
        tierLevel: unlocked ? 1 : 0,
        totalTiers: 1,
        nextTierName: null,
        nextTierTarget: null,
        rawProgress,
        progress: clampedProgress,
        target,
        barPercent: Math.min(100, Math.round((clampedProgress / Math.max(1, target)) * 100)),
      }
    },
  }
}

export const BADGE_DEFINITIONS = [
  makeTieredBadge({
    id: 'scoop_volume_track',
    category: 'Scoop Volume Milestones',
    getCurrent: ({ checkIns }) => checkIns.length,
    tiers: [
      { name: 'First Scoop', description: 'Log your very first check-in', emoji: '🍦', target: 1 },
      { name: 'Sundae Regular', description: 'Log 10 scoops', emoji: '🍨', target: 10 },
      { name: 'Pint Club', description: 'Log 25 scoops', emoji: '🫙', target: 25 },
      { name: 'Creamery Legend', description: 'Log 50 scoops', emoji: '🏅', target: 50 },
      { name: 'Ice Cream Archivist', description: 'Log 100 scoops', emoji: '📚', target: 100 },
      { name: "Scoop'd Grand Master", description: 'Log 175 scoops', emoji: '👑', target: 175 },
    ],
  }),

  makeTieredBadge({
    id: 'scoopd_at_home_track',
    category: "Scoop'd at Home",
    getCurrent: ({ checkIns }) => countByPredicate(checkIns, isAtHomeCheckIn),
    tiers: [
      {
        name: 'Just a taste',
        description: "Log 1 check-in Scoop'd at Home",
        emoji: '🏠',
        target: 1,
      },
      {
        name: "They won't notice one scoop",
        description: "Log 5 check-ins Scoop'd at Home",
        emoji: '🥄',
        target: 5,
      },
      {
        name: 'Just one scoop',
        description: "Log 10 check-ins Scoop'd at Home",
        emoji: '🍨',
        target: 10,
      },
      {
        name: 'The whole pint',
        description: "Log 20 check-ins Scoop'd at Home",
        emoji: '🫙',
        target: 20,
      },
      {
        name: 'A whole Gallon!?',
        description: "Log 45+ check-ins Scoop'd at Home",
        emoji: '🫗',
        target: 45,
      },
    ],
  }),

  makeTieredBadge({
    id: 'waffle_cone_track',
    category: 'Vessel & Cone Badges',
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => getVesselText(c).includes('waffle')),
    tiers: [
      { name: 'Just Waffling', description: 'Log 5 scoops in a waffle cone', emoji: '🧇', target: 5 },
      { name: 'Waffle Lot of Cones', description: 'Log 10 scoops in a waffle cone', emoji: '🍦', target: 10 },
      { name: 'Awfully Waffley', description: 'Log 25 scoops in a waffle cone', emoji: '🌟', target: 25 },
      { name: 'Waffle Royalty', description: 'Log 50 scoops in a waffle cone', emoji: '👑', target: 50 },
    ],
  }),
  makeTieredBadge({
    id: 'cup_track',
    category: 'Vessel & Cone Badges',
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => getVesselText(c).includes('cup')),
    tiers: [
      { name: 'Kiddie Cup', description: 'Log 5 scoops in a cup', emoji: '🥤', target: 5 },
      { name: 'Cup and Coming', description: 'Log 10 scoops in a cup', emoji: '📈', target: 10 },
      { name: 'My Cup Runneth Over', description: 'Log 25 scoops in a cup', emoji: '🌊', target: 25 },
      { name: 'World Cup', description: 'Log 50 scoops in a cup', emoji: '🏆', target: 50 },
    ],
  }),
  makeStandaloneBadge({
    id: 'sugar_cone_purist',
    name: 'Sugar, Sugar',
    description: 'Log 5 scoops in a sugar cone',
    category: 'Vessel & Cone Badges',
    emoji: '🍬',
    target: 5,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => getVesselText(c).includes('sugar')),
  }),
  makeStandaloneBadge({
    id: 'cake_cone_purist',
    name: 'Piece of Cake',
    description: 'Log 5 scoops in a cake cone',
    category: 'Vessel & Cone Badges',
    emoji: '🎂',
    target: 5,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => getVesselText(c).includes('cake')),
  }),
  makeStandaloneBadge({
    id: 'dont_tell_mom',
    name: "Don't Tell Mom",
    description: 'Log 5 scoops from a Pint vessel',
    category: 'Vessel & Cone Badges',
    emoji: '🤫',
    target: 5,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => getVesselText(c).includes('pint')),
  }),
  makeStandaloneBadge({
    id: 'frequent_flyer',
    name: 'Frequent Flyer',
    description: 'Log 3 tasting flights',
    category: 'Vessel & Cone Badges',
    emoji: '✈️',
    target: 3,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => getVesselText(c).includes('flight')),
  }),
  makeStandaloneBadge({
    id: 'sundae_best',
    name: 'Sundae Best',
    description: 'Log 3 sundaes',
    category: 'Vessel & Cone Badges',
    emoji: '🎩',
    target: 3,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => getVesselText(c).includes('sundae')),
  }),
  makeStandaloneBadge({
    id: 'counts_as_lunch',
    name: 'That Counts as Lunch',
    description: 'Log 3 ice cream sandwiches',
    category: 'Vessel & Cone Badges',
    emoji: '🥪',
    target: 3,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => getVesselText(c).includes('sandwich')),
  }),

  makeTieredBadge({
    id: 'unique_flavors_track',
    category: 'Flavor & Combo Creativity',
    getCurrent: ({ checkIns }) => countUniqueFlavors(checkIns),
    tiers: [
      { name: 'Flavor Adventurer', description: 'Log 10 unique flavors', emoji: '🧭', target: 10 },
      { name: 'Flavor Chemist', description: 'Log 25 unique flavors', emoji: '🧪', target: 25 },
      { name: 'Flavor Thrill Seeker', description: 'Log 50 unique flavors', emoji: '🎢', target: 50 },
    ],
  }),
  makeTieredBadge({
    id: 'combo_scoops_track',
    category: 'Flavor & Combo Creativity',
    getCurrent: ({ checkIns }) => countByPredicate(checkIns, isComboScoop),
    tiers: [
      { name: 'Double Trouble', description: 'Log 5 combo scoops', emoji: '✌️', target: 5 },
      { name: 'Combo Architect', description: 'Log 20 combo scoops', emoji: '🏗️', target: 20 },
    ],
  }),
  makeStandaloneBadge({
    id: 'style_hopper',
    name: 'Style Hopper',
    description: 'Log scoops across 4+ base styles',
    category: 'Flavor & Combo Creativity',
    emoji: '🎨',
    target: 4,
    getCurrent: ({ checkIns }) =>
      countUnique(checkIns.flatMap(getCheckInStyles), normalizeStr),
  }),
  makeStandaloneBadge({
    id: 'tasting_note_poet',
    name: 'Tasting Note Poet',
    description: 'Tag tasting notes on 15 different scoops',
    category: 'Flavor & Combo Creativity',
    emoji: '✍️',
    target: 15,
    getCurrent: ({ checkIns }) => countByPredicate(checkIns, hasTastingNotes),
  }),
  {
    id: 'no_skip_critic',
    // Suggesting it would nudge people to rate a scoop lower than they mean
    canSuggest: () => false,
    name: 'No-Skip Critic',
    description: 'Rate one scoop 5.0 and a different scoop 1.0 or lower',
    category: 'Flavor & Combo Creativity',
    emoji: '⚖️',
    isTiered: false,
    target: 2,
    totalTiers: 1,
    evaluate: ({ checkIns }) => {
      const hasRating = (checkIn, matches) =>
        getFlavorSummary(checkIn).flavors.some((flavor) => matches(flavor.rating))
      const loved = checkIns.filter((c) => hasRating(c, (rating) => rating === 5))
      const disliked = checkIns.filter((c) => hasRating(c, (rating) => rating <= 1))
      // Two flavors in one scoop don't count, so it takes two different scoops
      const unlocked = loved.some((c) => disliked.some((other) => other !== c))
      const doneCount = unlocked ? 2 : loved.length + disliked.length > 0 ? 1 : 0
      return {
        unlocked,
        isMaxTier: unlocked,
        tierLevel: unlocked ? 1 : 0,
        totalTiers: 1,
        nextTierName: null,
        nextTierTarget: null,
        rawProgress: doneCount,
        progress: doneCount,
        target: 2,
        barPercent: Math.round((doneCount / 2) * 100),
      }
    },
  },
  makeStandaloneBadge({
    id: 'plain_and_proud',
    name: 'Plain and Proud',
    description: 'Log plain vanilla 5 times',
    category: 'Flavor & Combo Creativity',
    emoji: '🍦',
    target: 5,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => getFlavorNames(c).some(isPlainVanilla)),
  }),
  makeStandaloneBadge({
    id: 'odd_flavor',
    name: "Wait, That's a Flavor?",
    description: 'Log something odd, like olive oil, corn or blue cheese',
    category: 'Flavor & Combo Creativity',
    emoji: '🌶️',
    target: 1,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => getFlavorNames(c).some(isOddFlavor)),
  }),
  makeTieredBadge({
    id: 'creature_of_habit',
    category: 'Flavor & Combo Creativity',
    getCurrent: ({ checkIns }) => maxTimesSameFlavor(checkIns),
    tiers: [
      { name: 'Creature of Habit', description: 'Log the same flavor 5 times', emoji: '🔁', target: 5 },
      { name: 'Same Scoop, Different Day', description: 'Log the same flavor 10 times', emoji: '📅', target: 10 },
      { name: 'Going Steady', description: 'Log the same flavor 25 times', emoji: '💞', target: 25 },
      { name: 'Happily Ever Flavor', description: 'Log the same flavor 50 times', emoji: '💍', target: 50 },
    ],
  }),

  makeTieredBadge({
    id: 'country_explorer_track',
    // Another country is rarely within reach
    canSuggest: () => false,
    category: 'Travel, Cities & Countries',
    getCurrent: ({ checkIns }) =>
      countUnique(
        checkIns.filter((c) => !isAtHomeCheckIn(c)),
        (c) => normalizeStr(c?.flavors?.makers?.country)
      ),
    tiers: [
      { name: 'Passport Scooper', description: 'Log scoops in 2+ countries', emoji: '🛂', target: 2 },
      { name: 'Globe Trotter', description: 'Log scoops in 5+ countries', emoji: '🌍', target: 5 },
    ],
  }),
  makeTieredBadge({
    id: 'city_explorer_track',
    category: 'Travel, Cities & Countries',
    getCurrent: ({ checkIns }) =>
      countUnique(
        checkIns.filter((c) => !isAtHomeCheckIn(c)),
        (c) => normalizeStr(c?.flavors?.makers?.city)
      ),
    tiers: [
      { name: 'Out of Towner', description: 'Log scoops in 3 different cities', emoji: '🧳', target: 3 },
      { name: 'City Hopper', description: 'Log scoops in 10 different cities', emoji: '🏙️', target: 10 },
      { name: 'Cone Voyage', description: 'Log scoops in 25 different cities', emoji: '🛳️', target: 25 },
      { name: 'Rocky Road Warrior', description: 'Log scoops in 50 different cities', emoji: '🗺️', target: 50 },
    ],
  }),
  makeTieredBadge({
    id: 'parlor_regular',
    category: 'Travel, Cities & Countries',
    getCurrent: ({ checkIns }) => maxVisitsToSameMaker(checkIns),
    tiers: [
      { name: 'The Usual, Please', description: 'Log 5 scoops at the same shop or brand', emoji: '🏪', target: 5 },
      { name: 'They Know My Order', description: 'Log 10 scoops at the same shop or brand', emoji: '👋', target: 10 },
      { name: 'Part of the Furniture', description: 'Log 25 scoops at the same shop or brand', emoji: '🪑', target: 25 },
      { name: 'Basically Own the Place', description: 'Log 50 scoops at the same shop or brand', emoji: '🔑', target: 50 },
    ],
  }),
  makeStandaloneBadge({
    id: 'local_scout',
    name: 'Local Scout',
    description: 'Log scoops at 10 different shops or brands',
    category: 'Travel, Cities & Countries',
    emoji: '🔎',
    target: 10,
    getCurrent: ({ checkIns }) => countUnique(checkIns, getMakerGroupKey),
  }),

  makeStandaloneBadge({
    id: 'winter_scoop',
    name: 'Brrr-ave',
    description: 'Log a scoop in December, January or February',
    category: 'Seasons & Outings',
    emoji: '🥶',
    target: 1,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => {
        const info = getLocalHourAndDay(c)
        return info ? getSeason(info.date) === WINTER : false
      }),
    canSuggest: () => getSeason(new Date()) === WINTER,
  }),
  makeStandaloneBadge({
    id: 'four_seasons',
    name: 'Four Seasons',
    description: 'Log a scoop in winter, spring, summer and fall',
    category: 'Seasons & Outings',
    emoji: '📅',
    target: 4,
    getCurrent: ({ checkIns }) => countSeasons(checkIns),
  }),
  makeStandaloneBadge({
    id: 'double_dip',
    name: 'Double Dip',
    description: 'Visit two shops in one day',
    category: 'Seasons & Outings',
    emoji: '🏃',
    target: 2,
    getCurrent: ({ checkIns }) => maxShopsInOneDay(checkIns),
  }),

  makeStandaloneBadge({
    id: BIRTHDAY_BADGE_ID,
    name: "Happy Scoop'day!",
    description: 'Log a scoop on your birthday',
    category: HOLIDAY_CATEGORY,
    emoji: '🎂',
    target: 1,
    getCurrent: ({ checkIns, birthday }) =>
      countByPredicate(checkIns, (c) => {
        const info = getLocalHourAndDay(c)
        return info ? isBirthdayOn(info.date, birthday) : false
      }),
    canSuggest: ({ birthday }) => isSoon((date) => isBirthdayOn(date, birthday)),
  }),
  ...HOLIDAYS.map((holiday) =>
    makeStandaloneBadge({
      id: holiday.id,
      name: holiday.name,
      description: holiday.description,
      category: HOLIDAY_CATEGORY,
      emoji: holiday.emoji,
      target: 1,
      getCurrent: ({ checkIns }) =>
        countByPredicate(checkIns, (c) => {
          const info = getLocalHourAndDay(c)
          return info ? holiday.isOnDay(info.date) : false
        }),
      canSuggest: () => isSoon(holiday.isOnDay),
    })
  ),

  makeTieredBadge({
    id: 'social_circle_track',
    category: 'Social & Community Badges',
    getCurrent: ({ followingCount }) => followingCount || 0,
    tiers: [
      { name: 'Circle Starter', description: 'Follow 3 friends', emoji: '🤝', target: 3 },
      { name: 'Cone-nected', description: 'Follow 6 friends', emoji: '🔗', target: 6 },
      { name: 'Scoop Squad', description: 'Follow 10 friends', emoji: '👯', target: 10 },
      { name: 'Ice Cream Social', description: 'Follow 20 friends', emoji: '🎉', target: 20 },
      { name: 'Scoop-lebrity', description: 'Follow 40 friends', emoji: '🌟', target: 40 },
    ],
  }),
  makeTieredBadge({
    id: 'hype_scooper',
    category: 'Social & Community Badges',
    getCurrent: ({ reactionsGivenCount }) => reactionsGivenCount || 0,
    tiers: [
      {
        name: 'Nice Scoop',
        description: 'Give 5 "Scoop!" reactions to other people\'s check-ins',
        emoji: '👏',
        target: 5,
      },
      {
        name: 'Hype Scooper',
        description: 'Give 25 "Scoop!" reactions to other people\'s check-ins',
        emoji: '📣',
        target: 25,
      },
      {
        name: 'Hype Machine',
        description: 'Give 75 "Scoop!" reactions to other people\'s check-ins',
        emoji: '🔥',
        target: 75,
      },
      {
        name: 'Scoop! There It Is',
        description: 'Give 150 "Scoop!" reactions to other people\'s check-ins',
        emoji: '🙌',
        target: 150,
      },
    ],
  }),
  makeTieredBadge({
    id: 'flavor_conversationalist',
    category: 'Social & Community Badges',
    getCurrent: ({ commentsGivenCount }) => commentsGivenCount || 0,
    tiers: [
      {
        name: 'Ice Breaker',
        description: 'Leave 3 comments on scoops',
        emoji: '🧊',
        target: 3,
      },
      {
        name: 'Flavor Conversationalist',
        description: 'Leave 15 comments on scoops',
        emoji: '💬',
        target: 15,
      },
      {
        name: 'The Inside Scoop',
        description: 'Leave 40 comments on scoops',
        emoji: '📰',
        target: 40,
      },
      {
        name: 'Never a Dull Cone-versation',
        description: 'Leave 100 comments on scoops',
        emoji: '🎙️',
        target: 100,
      },
    ],
  }),
  makeStandaloneBadge({
    id: 'better_together',
    name: 'Better Together',
    description: 'Tag friends in 5 scoops',
    category: 'Social & Community Badges',
    emoji: '🍨',
    target: 5,
    getCurrent: ({ checkIns }) => countByPredicate(checkIns, hasTaggedFriends),
  }),

  makeStandaloneBadge({
    id: 'late_night_craving',
    name: 'Late Night Craving',
    description: 'Log a scoop after 9:00 PM local time',
    category: SECRET_CATEGORY,
    emoji: '🌙',
    target: 1,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => {
        const info = getLocalHourAndDay(c)
        return info ? info.hour >= 21 : false
      }),
  }),
  makeStandaloneBadge({
    id: 'morning_brain_freeze',
    name: 'Morning Brain Freeze',
    description: 'Log a scoop before 11:00 AM',
    category: SECRET_CATEGORY,
    emoji: '🌅',
    target: 1,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => {
        const info = getLocalHourAndDay(c)
        return info ? info.hour < 11 : false
      }),
  }),
  {
    id: 'weekend_indulgence',
    name: 'Weekend Indulgence',
    description: 'Log scoops on both Saturday and Sunday in the same weekend',
    category: SECRET_CATEGORY,
    emoji: '🗓️',
    isTiered: false,
    target: 1,
    totalTiers: 1,
    evaluate: ({ checkIns }) => {
      const unlocked = hasSaturdayAndSundaySameWeekend(checkIns)
      return {
        unlocked,
        isMaxTier: unlocked,
        tierLevel: unlocked ? 1 : 0,
        totalTiers: 1,
        nextTierName: null,
        nextTierTarget: null,
        rawProgress: unlocked ? 1 : 0,
        progress: unlocked ? 1 : 0,
        target: 1,
        barPercent: unlocked ? 100 : 0,
      }
    },
  },
  makeStandaloneBadge({
    id: 'lunch_dessert',
    name: 'Lunch Dessert',
    description: 'Log a scoop between 11:00 AM and 4:00 PM local time',
    category: SECRET_CATEGORY,
    emoji: '☀️',
    target: 1,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => {
        const info = getLocalHourAndDay(c)
        return info ? info.hour >= 11 && info.hour < 16 : false
      }),
  }),
  makeStandaloneBadge({
    id: 'perfect_harmony',
    name: 'Perfect Harmony',
    description: 'Log a combo scoop rated 4.5 or higher',
    category: SECRET_CATEGORY,
    emoji: '🎶',
    target: 1,
    getCurrent: ({ checkIns }) =>
      countByPredicate(checkIns, (c) => isComboScoop(c) && getComboRating(c) >= 4.5),
  }),

  makeTieredBadge({
    id: 'scoop_photography_track',
    category: 'Photos',
    getCurrent: ({ checkIns }) => countByPredicate(checkIns, hasPhoto),
    tiers: [
      { name: 'Amateurish Photographer', description: 'Log 5 scoops with a photo', emoji: '📸', target: 5 },
      { name: 'Photogenic', description: 'Log 10 scoops with a photo', emoji: '✨', target: 10 },
      { name: 'Local Art Gallery', description: 'Log 25 scoops with a photo', emoji: '🖼️', target: 25 },
      { name: 'Lactose Louvre', description: 'Log 50 scoops with a photo', emoji: '🏛️', target: 50 },
    ],
  }),
]

export function evaluateBadges(context) {
  const safeCtx = {
    checkIns: Array.isArray(context?.checkIns) ? context.checkIns : [],
    followingCount: Number(context?.followingCount || 0),
    reactionsGivenCount: Number(context?.reactionsGivenCount || 0),
    commentsGivenCount: Number(context?.commentsGivenCount || 0),
    // Only known for your own badges
    birthday: context?.birthday || null,
  }

  return BADGE_DEFINITIONS.map((badge) => {
    const result = badge.evaluate(safeCtx)
    return {
      ...badge,
      ...result,
      isSuggested: badge.canSuggest?.(safeCtx) ?? true,
    }
  })
}

/**
 * The badges (or next levels) a member is closest to, at most one from each category so they
 * aren't all alike. Takes what `evaluateBadges` returns. Secret badges are never included.
 */
export function getBadgesWithinReach(badges = [], limit = 3) {
  const closeness = ({ category, progress, target }) => {
    // A holiday is only suggested the week before, so it goes first while there's time
    if (category === HOLIDAY_CATEGORY) return 1
    // One more scoop is all it takes, even though the progress is still 0
    return target === 1 ? 0.5 : progress / target
  }

  const candidates = badges
    .filter((badge) => !badge.isMaxTier && badge.category !== SECRET_CATEGORY)
    .filter((badge) => badge.isSuggested)
    .sort((a, b) => closeness(b) - closeness(a) || a.target - b.target)

  const categories = new Set()
  const picked = []
  for (const badge of candidates) {
    if (picked.length === limit) break
    if (categories.has(badge.category)) continue
    categories.add(badge.category)
    const { name, description, emoji } = (badge.unlocked && badge.nextTier) || badge
    picked.push({
      id: badge.id,
      name,
      description,
      emoji,
      progress: badge.progress,
      target: badge.target,
    })
  }
  return picked
}

/** What a badge says at the level someone earned, or null if the badge no longer exists. */
export function getBadgeAtLevel(badgeId, level) {
  const badge = BADGE_DEFINITIONS.find(({ id }) => id === badgeId)
  const wording = badge?.isTiered ? badge.tiers[Number(level) - 1] : badge
  if (!wording) return null
  return {
    name: wording.name,
    description: wording.description,
    emoji: wording.emoji,
    isTiered: badge.isTiered,
    totalTiers: badge.totalTiers,
  }
}

export function getBadgeUnlockKey(badge) {
  if (!badge) return ''
  return badge.isTiered
    ? `${badge.id}:tier:${badge.tierLevel}`
    : `${badge.id}:unlocked`
}

export function detectNewBadgeUnlocks(previousBadges = [], nextBadges = [], seenKeys = new Set()) {
  const prevMap = new Map()
  for (const prev of previousBadges) {
    if (prev?.unlocked) {
      prevMap.set(prev.id, Number(prev.tierLevel || 1))
    }
  }

  return nextBadges.filter((badge) => {
    if (!badge?.unlocked) return false
    const key = getBadgeUnlockKey(badge)
    if (seenKeys.has(key)) return false

    const prevTier = prevMap.get(badge.id) || 0
    const nextTier = Number(badge.tierLevel || 1)
    return nextTier > prevTier
  })
}