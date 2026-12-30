import { createClient } from '@supabase/supabase-js'

// The practice database, never the live one. It's written here instead of in a
// setting, so these tests can't be pointed at real members by mistake.
export const PRACTICE_URL = 'https://ndppgrvmfntkvcotikth.supabase.co'

const KEY = process.env.PRACTICE_KEY
const PASSWORD = process.env.PRACTICE_TESTER_PASSWORD

/** Someone using the app without logging in. */
export function signedOut() {
  return createClient(PRACTICE_URL, KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

/** Logs in as a made-up member by username. They all share one password. */
export async function logInAs(username) {
  const db = signedOut()
  const { data, error } = await db.auth.signInWithPassword({
    email: `${username}@example.com`,
    password: PASSWORD,
  })
  if (error) throw new Error(`Couldn't log in as ${username}: ${error.message}`)
  return { db, id: data.user.id }
}

/** Logs in as one of the privacy tests' members, like 'ava' for privacy_ava. */
export const logIn = (name) => logInAs(`privacy_${name}`)

/**
 * Says why the tests can't run at all, or null if they can. A sleeping database
 * says nothing about privacy, so it must never look like a failed privacy test.
 */
export async function whyNotReady() {
  if (!KEY || !PASSWORD) {
    return 'PRACTICE_KEY and PRACTICE_TESTER_PASSWORD are missing. On GitHub they belong in Settings > Secrets and variables > Actions, and on a computer in .env.privacy.'
  }

  let answer = ''
  for (let attempt = 1; attempt <= 3; attempt++) {
    if (attempt > 1) await new Promise((resolve) => setTimeout(resolve, 5000))
    try {
      const res = await fetch(`${PRACTICE_URL}/auth/v1/health`, {
        headers: { apikey: KEY },
        signal: AbortSignal.timeout(20000),
      })
      if (res.ok) {
        const ava = await logIn('ava')
        await ava.db.auth.signOut({ scope: 'local' })
        return null
      }
      if (res.status === 401) return 'The practice database is awake, but PRACTICE_KEY is wrong.'
      answer = `it answered ${res.status}`
    } catch (err) {
      answer = err.message
    }
  }
  return `The practice database can't be used (${answer}). It's probably asleep: open scoopd-practice in Supabase, choose Resume project, wait a few minutes and run this again.`
}
