import { createClient } from '@supabase/supabase-js'

const rawUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '')
const supabaseKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim()

// Supabase's own default name. Changing it would log everyone out.
const storageKey = `sb-${new URL(rawUrl).hostname.split('.')[0]}-auth-token`

export const supabase = createClient(rawUrl, supabaseKey, { auth: { storageKey } })

/**
 * The login saved on this device, without waiting for Supabase to confirm it.
 * Lets the app show its saved screens at once. Supabase still checks the login
 * before it sends any data, and `App.jsx` shows the login screen if it has ended.
 */
export function readStoredSession() {
  // Links from emails carry their own login, so let Supabase handle those first
  if (/access_token|error|code=/.test(window.location.hash + window.location.search)) return null
  try {
    const stored = JSON.parse(window.localStorage.getItem(storageKey))
    return stored?.user?.id && stored.refresh_token ? stored : null
  } catch {
    return null
  }
}
