import { afterEach, describe, expect, it, vi } from 'vitest'
import { evaluateBadges, getBadgesWithinReach } from '../src/lib/badges'
import { computeCheckInBadgeMap } from '../src/lib/badgeAttribution'
import { isBirthdayOn, parseBirthday } from '../src/lib/birthday'
import { HOLIDAYS } from '../src/lib/holidays'
import { makeScoop } from './makeScoop'

/** Every day of a year a holiday falls on, like "7/4". */
function getDays(id, year) {
  const { isOnDay } = HOLIDAYS.find((holiday) => holiday.id === id)
  const days = []
  for (let day = 1; day <= 366; day += 1) {
    const date = new Date(year, 0, day, 14)
    if (date.getFullYear() === year && isOnDay(date)) {
      days.push(`${date.getMonth() + 1}/${date.getDate()}`)
    }
  }
  return days
}

describe('when each holiday is', () => {
  it.each([
    ['holiday_new_year', 2027, ['1/1', '12/31']],
    ['holiday_lunar_new_year', 2026, ['2/17']],
    ['holiday_lunar_new_year', 2027, ['2/6']],
    ['holiday_lunar_new_year', 2028, ['1/26']],
    ['holiday_ice_cream_breakfast', 2027, ['2/6']],
    ['holiday_valentines', 2027, ['2/14']],
    ['holiday_pi_day', 2027, ['3/14']],
    ['holiday_st_patricks', 2027, ['3/17']],
    ['holiday_fourth_of_july', 2027, ['7/4']],
    ['holiday_national_ice_cream', 2027, ['7/18']],
    ['holiday_halloween', 2027, ['10/31']],
    ['holiday_thanksgiving', 2026, ['11/26']],
    ['holiday_thanksgiving', 2027, ['11/25']],
    ['holiday_christmas', 2027, ['12/24', '12/25']],
  ])('%s in %i', (id, year, days) => expect(getDays(id, year)).toEqual(days))

  it('Hanukkah is the first evening and the eight days after it', () => {
    const days = getDays('holiday_hanukkah', 2026)
    expect(days).toHaveLength(9)
    expect([days[0], days[8]]).toEqual(['12/4', '12/12'])
    expect(getDays('holiday_hanukkah', 2027)[0]).toBe('12/24')
  })
})

describe('holiday badges', () => {
  afterEach(() => vi.useRealTimers())

  it('are earned by a scoop on the day', () => {
    const badges = evaluateBadges({
      checkIns: [makeScoop({ created_at: new Date(2026, 9, 31, 20).toISOString() })],
    })
    const earned = badges.filter((badge) => badge.category === 'Holidays' && badge.unlocked)
    expect(earned.map((badge) => badge.name)).toEqual(['I Scream'])
  })

  it('come first in Within reach, but only during the week before', () => {
    const suggestOn = (...date) => {
      vi.useFakeTimers({ now: new Date(...date) })
      return getBadgesWithinReach(evaluateBadges({}))[0].name
    }
    expect(suggestOn(2026, 11, 28)).toBe('New Year, New Scoop')
    expect(suggestOn(2027, 0, 2)).not.toBe('New Year, New Scoop')
    expect(suggestOn(2027, 9, 23)).not.toBe('I Scream')
    expect(suggestOn(2027, 9, 24)).toBe('I Scream')
  })
})

describe('birthday badge', () => {
  afterEach(() => vi.useRealTimers())

  const scoop = makeScoop({ created_at: new Date(2027, 6, 14, 20).toISOString() })
  const isEarned = (birthday) =>
    evaluateBadges({ checkIns: [scoop], birthday }).find((badge) => badge.id === 'birthday').unlocked

  it('is earned only by a scoop on your birthday', () => {
    expect(isEarned('07-14')).toBe(true)
    expect(isEarned('07-15')).toBe(false)
    expect(isEarned(null)).toBe(false)
  })

  it('goes on the birthday scoop', () => {
    const ids = (birthday) =>
      (computeCheckInBadgeMap([scoop], birthday).get(scoop.id) || []).map((badge) => badge.id)
    expect(ids('07-14')).toContain('birthday')
    expect(ids(null)).not.toContain('birthday')
  })

  it('is suggested only in the week before, once a birthday is saved', () => {
    const isSuggested = (birthday, ...date) => {
      vi.useFakeTimers({ now: new Date(...date) })
      return getBadgesWithinReach(evaluateBadges({ birthday })).some((b) => b.id === 'birthday')
    }
    expect(isSuggested('06-08', 2027, 5, 1)).toBe(true)
    expect(isSuggested('06-09', 2027, 5, 1)).toBe(false)
    expect(isSuggested(null, 2027, 5, 1)).toBe(false)
  })

  it('counts a February 29 birthday on February 28 when there is no leap day', () => {
    expect(isBirthdayOn(new Date(2027, 1, 28), '02-29')).toBe(true)
    expect(isBirthdayOn(new Date(2028, 1, 28), '02-29')).toBe(false)
    expect(isBirthdayOn(new Date(2028, 1, 29), '02-29')).toBe(true)
  })

  it('ignores days that are not real', () => {
    expect(parseBirthday('07-14')).toEqual({ month: 7, day: 14 })
    for (const value of ['02-30', '13-01', '00-10', '7-4', '', null]) {
      expect(parseBirthday(value)).toBeNull()
    }
  })
})
