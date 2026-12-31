// When a scoop was had. Most are logged on the spot, so `created_at` is the answer and
// nothing else is saved. For one added later, `had_on` is the day they picked and
// `had_time` the time, if they remember it. Both are as on their own clock, so the day
// is the same for everyone, wherever they are. `created_at` stays when it was logged,
// which is what the Feed is sorted by.

/** A date as the date box has it: "2026-12-14". */
export function toDayValue(date) {
  const pad = (number) => String(number).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function toDate(day, time) {
  const [year, month, date] = day.split('-').map(Number)
  // The middle of the day stands in for a time they didn't give
  const [hour, minute] = (time || '12:00').split(':').map(Number)
  return new Date(year, month - 1, date, hour, minute)
}

/** When a scoop was had, or null if it can't be told. */
export function getScoopDate(checkIn) {
  if (checkIn?.had_on) return toDate(checkIn.had_on, checkIn.had_time)
  const date = new Date(checkIn?.created_at || NaN)
  return Number.isNaN(date.getTime()) ? null : date
}

/** False for a scoop added later without its time. */
export const isScoopTimeKnown = (checkIn) => !checkIn?.had_on || Boolean(checkIn.had_time)

const formatDay = (date) =>
  date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })

/** The day a scoop was had, such as "Dec 14, 2026". */
export function formatScoopDate(checkIn) {
  const date = getScoopDate(checkIn)
  return date ? formatDay(date) : ''
}

/** For sorting scoops by when they were had, newest first. */
export function compareNewestFirst(a, b) {
  return (
    (getScoopDate(b) || 0) - (getScoopDate(a) || 0) ||
    new Date(b.created_at) - new Date(a.created_at)
  )
}

/** A time as the time box has it: "21:30". */
const toTimeValue = (date) =>
  [date.getHours(), date.getMinutes()].map((number) => String(number).padStart(2, '0')).join(':')

/** The day and time a scoop was logged, or null for a new one. */
function getWhenLogged(checkIn) {
  if (!checkIn?.created_at) return null
  const date = new Date(checkIn.created_at)
  return { day: toDayValue(date), time: toTimeValue(date) }
}

/** What the date and time boxes start with: for a new scoop, today without a time. */
export function getWhenHad(checkIn) {
  if (checkIn?.had_on) return { day: checkIn.had_on, time: checkIn.had_time?.slice(0, 5) || '' }
  return getWhenLogged(checkIn) || { day: toDayValue(new Date()), time: '' }
}

/**
 * The boxes after picking another day. The time it was logged only fits the day it was
 * logged, so it goes when the day changes and comes back with that day. A time they
 * picked themselves stays.
 */
export function changeDay(value, day, checkIn) {
  const logged = getWhenLogged(checkIn)
  if (!logged || day === value.day) return { ...value, day }
  if (value.day === logged.day && value.time === logged.time) return { day, time: '' }
  if (day === logged.day && !value.time) return logged
  return { ...value, day }
}

/** The boxes in words, such as "Today" or "Dec 14, 2026, 9:30 PM". */
export function describeWhenHad({ day, time }, now = new Date()) {
  if (!day) return 'Pick a day'
  const date = toDate(day, time)
  const label = day === toDayValue(now) ? 'Today' : formatDay(date)
  if (!time) return label
  return `${label}, ${date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
}

/** What is wrong with the date and time boxes, or an empty string. */
export function getWhenHadError({ day, time }, now = new Date()) {
  if (!day) return 'Please pick the day you had this.'
  // Half-typed years, such as 0002
  if (day < '1900') return 'Please check the year you had this.'
  if (day > toDayValue(now)) return 'The day you had this can’t be in the future.'
  if (time && toDate(day, time) > now) return 'The time you had this can’t be in the future.'
  return ''
}

/**
 * The columns to save. Empty when it was had as it was logged, because `created_at`
 * already says it. `checkIn` is the saved scoop, or nothing for a new one.
 */
export function getWhenHadColumns({ day, time }, checkIn) {
  const logged = getWhenLogged(checkIn) || getWhenHad()
  if (day === logged.day && time === logged.time) return { had_on: null, had_time: null }
  return { had_on: day, had_time: time || null }
}
