import { describe, expect, it } from 'vitest'
import { computeCheckInBadgeMap } from '../src/lib/badgeAttribution'
import { evaluateBadges } from '../src/lib/badges'
import {
  changeDay,
  compareNewestFirst,
  describeWhenHad,
  formatScoopDate,
  getWhenHad,
  getWhenHadColumns,
  getWhenHadError,
} from '../src/lib/scoopDate'
import { makeScoop } from './makeScoop'

// Logged on December 16, 2026 at 9:30 PM
const loggedAt = new Date(2026, 11, 16, 21, 30)
const loggedLate = (details) => makeScoop({ created_at: loggedAt.toISOString(), ...details })
const hasBadge = (id, scoop) =>
  evaluateBadges({ checkIns: [scoop] }).find((badge) => badge.id === id).unlocked

describe('the date on a scoop', () => {
  it('is when it was logged, unless they picked another day', () => {
    expect(formatScoopDate(loggedLate())).toBe('Dec 16, 2026')
    expect(formatScoopDate(loggedLate({ had_on: '2026-07-04' }))).toBe('Jul 4, 2026')
    expect(formatScoopDate(loggedLate({ had_on: '2026-07-04', had_time: '23:59:00' }))).toBe('Jul 4, 2026')
  })

  it('puts an old scoop added later in its place in the past', () => {
    const old = loggedLate({ had_on: '2026-07-04' })
    const older = makeScoop({ created_at: new Date(2026, 5, 1).toISOString() })
    const newer = makeScoop({ created_at: new Date(2026, 8, 1).toISOString() })
    expect([old, older, newer].sort(compareNewestFirst)).toEqual([newer, old, older])
  })
})

describe('the date and time boxes', () => {
  it('start on the saved day and time', () => {
    expect(getWhenHad(loggedLate())).toEqual({ day: '2026-12-16', time: '21:30' })
    expect(getWhenHad(loggedLate({ had_on: '2026-07-04' }))).toEqual({ day: '2026-07-04', time: '' })
    expect(getWhenHad().time).toBe('')
    expect(getWhenHad(loggedLate({ had_on: '2026-07-04', had_time: '18:05:00' }))).toEqual({
      day: '2026-07-04',
      time: '18:05',
    })
  })

  it('read as words', () => {
    expect(describeWhenHad({ day: '2026-12-16', time: '' }, loggedAt)).toBe('Today')
    expect(describeWhenHad({ day: '2026-07-04', time: '' }, loggedAt)).toBe('Jul 4, 2026')
    expect(describeWhenHad({ day: '2026-07-04', time: '18:05' }, loggedAt)).toMatch(/^Jul 4, 2026, 6:05\sPM$/)
  })

  it('drop the time it was logged when the day changes, but not a time they picked', () => {
    const scoop = loggedLate()
    const moved = changeDay(getWhenHad(scoop), '2026-07-04', scoop)
    expect(moved).toEqual({ day: '2026-07-04', time: '' })
    expect(changeDay(moved, '2026-12-16', scoop)).toEqual(getWhenHad(scoop))
    expect(changeDay({ day: '2026-12-16', time: '12:15' }, '2026-07-04', scoop).time).toBe('12:15')
  })

  it('save nothing for a new scoop had today, unless a time is given', () => {
    const today = getWhenHad()
    expect(getWhenHadColumns(today)).toEqual({ had_on: null, had_time: null })
    expect(getWhenHadColumns({ ...today, time: '00:00' })).toEqual({ had_on: today.day, had_time: '00:00' })
  })

  it('save nothing for the day and time it was logged', () => {
    const save = (day, time) => getWhenHadColumns({ day, time }, loggedLate())
    expect(save('2026-12-16', '21:30')).toEqual({ had_on: null, had_time: null })
    expect(save('2026-12-16', '')).toEqual({ had_on: '2026-12-16', had_time: null })
    expect(save('2026-12-16', '12:15')).toEqual({ had_on: '2026-12-16', had_time: '12:15' })
    expect(save('2026-07-04', '')).toEqual({ had_on: '2026-07-04', had_time: null })
  })

  it('refuse the future, an empty day and a half-typed year', () => {
    const check = (day, time = '') => getWhenHadError({ day, time }, loggedAt)
    expect(check('2026-12-16', '21:00')).toBe('')
    expect(check('2026-12-16', '22:00')).toMatch(/future/)
    expect(check('2026-12-17')).toMatch(/future/)
    expect(check('')).toMatch(/pick the day/)
    expect(check('0002-07-04')).toMatch(/year/)
  })
})

describe('badges for a scoop added later', () => {
  const TIME_BADGES = ['late_night_craving', 'morning_brain_freeze', 'lunch_dessert']
  const timeBadges = (scoop) => TIME_BADGES.filter((id) => hasBadge(id, scoop))

  it('go by the time they had it, not the time they logged it', () => {
    expect(timeBadges(loggedLate())).toEqual(['late_night_craving'])
    expect(timeBadges(loggedLate({ had_on: '2026-12-16', had_time: '12:15:00' }))).toEqual(['lunch_dessert'])
  })

  it('leave out the time badges when the time is unknown', () => {
    expect(timeBadges(loggedLate({ had_on: '2026-07-04' }))).toEqual([])
  })

  it('count holidays by the day they had it', () => {
    expect(hasBadge('holiday_fourth_of_july', loggedLate())).toBe(false)
    expect(hasBadge('holiday_fourth_of_july', loggedLate({ had_on: '2026-07-04' }))).toBe(true)
  })

  it('stay on the scoops that earned them first', () => {
    const first = makeScoop({ created_at: new Date(2026, 8, 1).toISOString() })
    const map = computeCheckInBadgeMap([first, loggedLate({ had_on: '2026-07-04' })])
    expect(map.get(first.id).map((badge) => badge.name)).toContain('First Scoop')
  })
})
