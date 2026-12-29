import { supabase } from './supabase'

export const BIRTHDAY_BADGE_ID = 'birthday'

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

/** How many days to offer for a month: 29 for February, and 31 until a month is picked. */
export const getDaysInMonth = (month) => (month ? new Date(2024, month, 0).getDate() : 31)

/** Reads "07-14" as { month: 7, day: 14 }, or null if it isn't a real day. */
export function parseBirthday(value) {
  const [, month, day] = (/^(\d{2})-(\d{2})$/.exec(value || '') || []).map(Number)
  if (!month || month > 12 || !day || day > getDaysInMonth(month)) return null
  return { month, day }
}

export function formatBirthday(month, day) {
  return `${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** February 29 counts on February 28 when there's no leap day. */
export function isBirthdayOn(date, birthday) {
  const parsed = parseBirthday(birthday)
  if (!parsed || date.getMonth() + 1 !== parsed.month) return false
  const lastDay = new Date(date.getFullYear(), parsed.month, 0).getDate()
  return date.getDate() === Math.min(parsed.day, lastDay)
}

/** The birthday saved with a member's login. No year, and only they can read it. */
export function getBirthday(user) {
  const value = user?.user_metadata?.birthday
  return parseBirthday(value) ? value : null
}

/**
 * Pass null to remove it. A birthday badge already on a scoop shows the old day to everyone,
 * so it comes off first. `syncUserBadgesToSupabase` puts it on the right scoop, if there is one.
 */
export async function saveBirthday(userId, birthday) {
  const { error: badgeError } = await supabase
    .from('user_badges')
    .update({ unlocked_checkin_id: null })
    .eq('user_id', userId)
    .eq('badge_id', BIRTHDAY_BADGE_ID)
  if (badgeError) throw badgeError

  const { error } = await supabase.auth.updateUser({ data: { birthday } })
  if (error) throw error
}
