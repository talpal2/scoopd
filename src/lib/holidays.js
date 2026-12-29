// Which days count for the holiday badges. Dates are the ones on the member's own clock.

const isOn = (month, ...days) => (date) => date.getMonth() + 1 === month && days.includes(date.getDate())

/** Such as the third Sunday in July: `isNth(3, 0, 7)`. Sunday is 0. */
const isNth = (nth, weekday, month) => (date) =>
  date.getMonth() + 1 === month &&
  date.getDay() === weekday &&
  Math.ceil(date.getDate() / 7) === nth

const addDays = (date, days) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12)

const hebrewCalendar = new Intl.DateTimeFormat('en-US-u-ca-hebrew', {
  month: 'long',
  day: 'numeric',
})

/** The day and month in the Hebrew calendar, such as "25 Kislev". */
function getHebrewDay(date) {
  const parts = hebrewCalendar.formatToParts(date)
  const get = (type) => parts.find((part) => part.type === type)?.value
  return `${get('day')} ${get('month')}`
}

// A list, because devices don't agree: some work out 2027 as February 7. Add years before it ends.
const LUNAR_NEW_YEARS = {
  2026: [2, 17],
  2027: [2, 6],
  2028: [1, 26],
  2029: [2, 13],
  2030: [2, 3],
  2031: [1, 23],
  2032: [2, 11],
  2033: [1, 31],
  2034: [2, 19],
  2035: [2, 8],
  2036: [1, 28],
  2037: [2, 15],
}

function isLunarNewYear(date) {
  const [month, day] = LUNAR_NEW_YEARS[date.getFullYear()] || []
  return date.getMonth() + 1 === month && date.getDate() === day
}

// Eight days from 25 Kislev, and the evening before, when the first candle is lit
function isHanukkah(date) {
  if (date.getMonth() > 0 && date.getMonth() < 10) return false
  return [-1, 0, 1, 2, 3, 4, 5, 6, 7].some(
    (day) => getHebrewDay(addDays(date, -day)) === '25 Kislev'
  )
}

export const HOLIDAYS = [
  {
    id: 'holiday_new_year',
    name: 'New Year, New Scoop',
    description: 'Log a scoop on December 31 or January 1',
    emoji: '🎆',
    isOnDay: (date) => isOn(12, 31)(date) || isOn(1, 1)(date),
  },
  {
    id: 'holiday_lunar_new_year',
    name: 'Lunar New Scoop',
    description: 'Log a scoop on Lunar New Year',
    emoji: '🧧',
    isOnDay: isLunarNewYear,
  },
  {
    id: 'holiday_ice_cream_breakfast',
    name: 'Breakfast of Champions',
    description: 'Log a scoop on Ice Cream for Breakfast Day, the first Saturday in February',
    emoji: '🥞',
    isOnDay: isNth(1, 6, 2),
  },
  {
    id: 'holiday_valentines',
    name: 'Be My Valen-cone',
    description: "Log a scoop on Valentine's Day",
    emoji: '💘',
    isOnDay: isOn(2, 14),
  },
  {
    id: 'holiday_pi_day',
    name: 'Pie à la Mode',
    description: 'Log a scoop on Pi Day, March 14',
    emoji: '🥧',
    isOnDay: isOn(3, 14),
  },
  {
    id: 'holiday_st_patricks',
    name: 'Lucky Scoop',
    description: "Log a scoop on St. Patrick's Day",
    emoji: '🍀',
    isOnDay: isOn(3, 17),
  },
  {
    id: 'holiday_fourth_of_july',
    name: 'Red, White and Scoop',
    description: 'Log a scoop on the Fourth of July',
    emoji: '🎇',
    isOnDay: isOn(7, 4),
  },
  {
    id: 'holiday_national_ice_cream',
    name: 'National Treasure',
    description: 'Log a scoop on National Ice Cream Day, the third Sunday in July',
    emoji: '🍨',
    isOnDay: isNth(3, 0, 7),
  },
  {
    id: 'holiday_halloween',
    name: 'I Scream',
    description: 'Log a scoop on Halloween',
    emoji: '👻',
    isOnDay: isOn(10, 31),
  },
  {
    id: 'holiday_thanksgiving',
    name: 'Second Stomach',
    description: 'Log a scoop on Thanksgiving, the fourth Thursday in November',
    emoji: '🦃',
    isOnDay: isNth(4, 4, 11),
  },
  {
    id: 'holiday_hanukkah',
    name: 'Festival of Bites',
    description: 'Log a scoop during Hanukkah',
    emoji: '🕎',
    isOnDay: isHanukkah,
  },
  {
    id: 'holiday_christmas',
    name: 'Jingle Cones',
    description: 'Log a scoop on Christmas Eve or Christmas Day',
    emoji: '🎄',
    isOnDay: isOn(12, 24, 25),
  },
]

/** Whether a day that `isOnDay` looks for is today or within the next week. */
export function isSoon(isOnDay, today = new Date()) {
  return [0, 1, 2, 3, 4, 5, 6, 7].some((days) => isOnDay(addDays(today, days)))
}
