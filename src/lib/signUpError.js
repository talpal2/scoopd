import { supabase } from './supabase'

// When a new account can't be saved, Supabase only says "Database error saving
// new user", whatever the cause. A taken username is the usual reason, so ask
// the database before telling the person that it is.
export async function getSignUpErrorMessage(error, username) {
  const message = error?.message || ''
  if (!/database error saving new user/i.test(message)) {
    return message || "We couldn't create your account. Please try again."
  }

  const { data: isTaken, error: lookupError } = await supabase.rpc('is_username_taken', {
    wanted: username,
  })

  if (isTaken) return `@${username} is already taken. Please try another username.`
  if (lookupError) {
    return `We couldn't create your account. @${username} may already be taken, so try another username.`
  }
  return "We couldn't create your account. Please try again in a moment."
}
