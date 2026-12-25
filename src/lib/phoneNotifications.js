import { supabase } from './supabase'

// Notifications that reach a phone or computer while Scoop'd is closed. Each
// device is turned on separately and kept in public.push_subscriptions. The
// database sends them (scripts/push/setup.sql) and public/sw.js shows them.

const wantedKey = (userId) => `scoopd_phone_notifications_${userId}`

function isWanted(userId) {
  try {
    return window.localStorage.getItem(wantedKey(userId)) === 'on'
  } catch {
    return false
  }
}

function setWanted(userId, wanted) {
  try {
    if (wanted) window.localStorage.setItem(wantedKey(userId), 'on')
    else window.localStorage.removeItem(wantedKey(userId))
  } catch {
    // Storage is off: they stay on until the member logs out
  }
}

const askedKey = (userId) => `scoopd_phone_notifications_asked_${userId}`

/** Whether this member already answered NotificationPrompt, or used the switch, on this device. */
export function wasAsked(userId) {
  try {
    return Boolean(window.localStorage.getItem(askedKey(userId)))
  } catch {
    // Storage is off, so the answer couldn't be remembered. Better not to ask at every open.
    return true
  }
}

export function rememberAsked(userId) {
  try {
    window.localStorage.setItem(askedKey(userId), new Date().toISOString())
  } catch {
    // Ignore storage quota errors
  }
}

function isSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

function isAppleTouchDevice() {
  // iPads say they are Macs, but Macs have no touch screen
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function isOnHomeScreen() {
  return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches
}

async function getSubscription() {
  const registration = await navigator.serviceWorker.getRegistration('/')
  return registration ? registration.pushManager.getSubscription() : null
}

function toBytes(base64Url) {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(window.atob(base64), (c) => c.charCodeAt(0))
}

/** The public key this device needs, or null if this database can't send notifications. */
async function loadPublicKey() {
  const { data, error } = await supabase.rpc('get_push_public_key')
  return error ? null : data
}

async function subscribe(publicKey) {
  await navigator.serviceWorker.register('/sw.js')
  const registration = await navigator.serviceWorker.ready
  const subscription =
    (await registration.pushManager.getSubscription()) ||
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: toBytes(publicKey),
    }))
  const { endpoint, keys } = subscription.toJSON()
  const { error } = await supabase.rpc('save_push_subscription', {
    p_endpoint: endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
  })
  if (error) throw error
}

async function stopThisDevice() {
  const subscription = await getSubscription()
  if (!subscription) return
  // Either one is enough to stop them, so one failing (such as offline) is fine
  await Promise.allSettled([
    subscription.unsubscribe(),
    supabase.from('push_subscriptions').delete().eq('endpoint', subscription.endpoint),
  ])
}

/**
 * Where this device stands: 'on', 'off', 'blocked' (refused in the phone's
 * settings), 'needs-home-screen' (iPhone browser tab), or 'unavailable'.
 */
export async function getPhoneNotificationStatus(userId) {
  if (!isSupported()) {
    return isAppleTouchDevice() && !isOnHomeScreen() ? 'needs-home-screen' : 'unavailable'
  }
  if (!(await loadPublicKey())) return 'unavailable'
  if (Notification.permission === 'denied') return 'blocked'
  if (Notification.permission !== 'granted' || !isWanted(userId)) return 'off'
  return (await getSubscription()) ? 'on' : 'off'
}

/** Call straight from a tap: phones only ask for permission then. Resolves to the new status. */
export async function turnOnPhoneNotifications(userId) {
  const permission = await Notification.requestPermission()
  if (permission === 'denied') return 'blocked'
  if (permission !== 'granted') return 'off'
  const publicKey = await loadPublicKey()
  if (!publicKey) throw new Error('No notification key')
  await subscribe(publicKey)
  setWanted(userId, true)
  return 'on'
}

export async function turnOffPhoneNotifications(userId) {
  setWanted(userId, false)
  await stopThisDevice()
  return 'off'
}

/**
 * Runs when the app opens. Phones sometimes drop a device's sign-up, so this
 * renews it, and it stops notifications meant for someone else who used this device.
 */
export async function refreshPhoneNotifications(userId) {
  if (!isSupported()) return
  if (!isWanted(userId)) return stopThisDevice()
  if (Notification.permission !== 'granted') return
  const publicKey = await loadPublicKey()
  if (publicKey) await subscribe(publicKey)
}

/** Before logging out, so this device stops getting the member's notifications. They come back at the next login. */
export async function pausePhoneNotifications() {
  if (!isSupported()) return
  const giveUp = new Promise((resolve) => window.setTimeout(resolve, 3000))
  await Promise.race([stopThisDevice().catch(() => {}), giveUp])
}

/** The scoop or person a tapped notification is about, from its address. */
export function readNotificationTarget(url) {
  const params = new URL(url, window.location.origin).searchParams
  const checkInId = params.get('scoop')
  const userId = params.get('person')
  return checkInId || userId ? { checkInId, userId } : null
}

/** The kinds a member can turn off one by one. Ids are columns of public.push_preferences. */
export const NOTIFICATION_TYPES = [
  { id: 'comments', label: 'Someone comments on my scoop' },
  { id: 'reactions', label: 'Someone gives me a Scoop!' },
  { id: 'tags', label: 'Someone tags me in a scoop' },
  { id: 'follows', label: 'Someone follows me' },
]

/** Resolves to `{ comments: true, ... }`, or null if it could not load. Everything starts on. */
export async function loadNotificationTypes(userId) {
  const { data, error } = await supabase
    .from('push_preferences')
    .select(NOTIFICATION_TYPES.map((type) => type.id).join(', '))
    .eq('user_id', userId)
    .maybeSingle()
  if (error) return null
  return data || Object.fromEntries(NOTIFICATION_TYPES.map((type) => [type.id, true]))
}

export async function saveNotificationType(userId, id, wanted) {
  return supabase.from('push_preferences').upsert({ user_id: userId, [id]: wanted })
}
