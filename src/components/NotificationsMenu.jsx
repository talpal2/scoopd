import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bell, UserPlus, Heart, MessageCircle, CheckCheck, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchAllByIds } from '../lib/fetchAll'

// Newest follows, reactions, and comments loaded, each
const MAX_PER_TYPE = 100
const REFRESH_INTERVAL_MS = 60 * 1000

function formatRelativeTime(isoString) {
  if (!isoString) return ''
  const ts = new Date(isoString).getTime()
  if (!Number.isFinite(ts)) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return 'just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 7) return `${diffDay}d ago`
  return new Date(ts).toLocaleDateString()
}

function readIdSetFromStorage(key) {
  try {
    const raw = window.localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) : []
    return new Set(Array.isArray(parsed) ? parsed : [])
  } catch {
    return new Set()
  }
}

function writeIdSetToStorage(key, set) {
  try {
    window.localStorage.setItem(key, JSON.stringify(Array.from(set).slice(-500)))
  } catch {
    // Ignore storage quota errors
  }
}

function readTimeFromStorage(key) {
  try {
    return window.localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

function writeTimeToStorage(key, value) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Ignore storage quota errors
  }
}

function toMs(isoString) {
  const ts = new Date(isoString || 0).getTime()
  return Number.isFinite(ts) ? ts : 0
}

// Clearing or reading everything remembers a point in time, so older activity
// that was never loaded is covered too. Badges carry this device's clock, so
// they are tracked by id instead.
function isCoveredBy(notif, isoTime) {
  return Boolean(isoTime) && notif.type !== 'badge' && toMs(notif.createdAt) <= toMs(isoTime)
}

function newestSocialTime(items, fallback) {
  return items.reduce(
    (newest, n) => (toMs(n.createdAt) > toMs(newest) ? n.createdAt : newest),
    fallback
  )
}

// Joins each reaction or comment to its scoop, so only the ones on your own scoops load
const MY_CHECK_IN_JOIN = 'check_ins!inner(user_id, flavor_breakdown, flavors(name))'

function getScoopLabel(checkIn) {
  return (
    checkIn?.flavor_breakdown?.items?.[0]?.name || checkIn?.flavors?.name || 'your scoop'
  )
}

export default function NotificationsMenu({
  userId,
  refreshKey = 0,
  badgeUnlocks = [],
  onSelectUser,
  onOpenCheckIn,
  onOpenBadges,
}) {
  const [open, setOpen] = useState(false)
  const [socialItems, setSocialItems] = useState([])
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [openError, setOpenError] = useState('')

  const readStorageKey = `scoopd_read_notifications_${userId}`
  const clearedStorageKey = `scoopd_cleared_notifications_${userId}`
  const readAtStorageKey = `scoopd_notifications_read_at_${userId}`
  const clearedAtStorageKey = `scoopd_notifications_cleared_at_${userId}`

  const [readIds, setReadIds] = useState(() => readIdSetFromStorage(readStorageKey))
  const [clearedIds, setClearedIds] = useState(() => readIdSetFromStorage(clearedStorageKey))
  const [readAt, setReadAt] = useState(() => readTimeFromStorage(readAtStorageKey))
  const [clearedAt, setClearedAt] = useState(() => readTimeFromStorage(clearedAtStorageKey))
  const loadingRef = useRef(false)
  const reloadWantedRef = useRef(false)

  const menuRef = useRef(null)

  const persistReadIds = useCallback(
    (nextSet) => {
      setReadIds(nextSet)
      writeIdSetToStorage(readStorageKey, nextSet)
    },
    [readStorageKey]
  )

  const persistClearedIds = useCallback(
    (nextSet) => {
      setClearedIds(nextSet)
      writeIdSetToStorage(clearedStorageKey, nextSet)
    },
    [clearedStorageKey]
  )

  const persistReadAt = useCallback(
    (nextTime) => {
      setReadAt(nextTime)
      writeTimeToStorage(readAtStorageKey, nextTime)
    },
    [readAtStorageKey]
  )

  const persistClearedAt = useCallback(
    (nextTime) => {
      setClearedAt(nextTime)
      writeTimeToStorage(clearedAtStorageKey, nextTime)
    },
    [clearedAtStorageKey]
  )

  useEffect(() => {
    function handleOutsideClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [])

  const fetchSocialNotifications = useCallback(async () => {
    try {
      const since = readTimeFromStorage(clearedAtStorageKey)
      const onlyUncleared = (query) => (since ? query.gt('created_at', since) : query)

      const [followsRes, reactionsRes, commentsRes] = await Promise.all([
        onlyUncleared(
          supabase
            .from('follows')
            .select('follower_id, following_id, created_at')
            .eq('following_id', userId)
        )
          .order('created_at', { ascending: false })
          .limit(MAX_PER_TYPE),
        onlyUncleared(
          supabase
            .from('reactions')
            .select(`id, checkin_id, user_id, created_at, ${MY_CHECK_IN_JOIN}`)
            .eq('check_ins.user_id', userId)
            .neq('user_id', userId)
        )
          .order('created_at', { ascending: false })
          .limit(MAX_PER_TYPE),
        onlyUncleared(
          supabase
            .from('comments')
            .select(`id, checkin_id, user_id, body, created_at, ${MY_CHECK_IN_JOIN}`)
            .eq('check_ins.user_id', userId)
            .neq('user_id', userId)
        )
          .order('created_at', { ascending: false })
          .limit(MAX_PER_TYPE),
      ])

      // Keep the current list if any part failed, rather than showing it half empty
      if (followsRes.error || reactionsRes.error || commentsRes.error) return

      const actorIds = new Set()
      for (const f of followsRes.data || []) {
        if (f.follower_id) actorIds.add(f.follower_id)
      }
      for (const r of reactionsRes.data || []) {
        if (r.user_id) actorIds.add(r.user_id)
      }
      for (const c of commentsRes.data || []) {
        if (c.user_id) actorIds.add(c.user_id)
      }

      const profileMap = new Map()
      if (actorIds.size > 0) {
        const { data: profiles, error } = await fetchAllByIds(Array.from(actorIds), (ids) =>
          supabase.from('profiles').select('id, username, display_name').in('id', ids).order('id')
        )
        if (error) return
        for (const p of profiles || []) {
          profileMap.set(p.id, p.username || p.display_name || 'scooper')
        }
      }

      const next = []

      for (const f of followsRes.data || []) {
        const handle = profileMap.get(f.follower_id) || 'Someone'
        next.push({
          id: `follow-${f.follower_id}-${f.following_id}-${f.created_at || ''}`,
          type: 'follow',
          actorId: f.follower_id,
          text: `@${handle} started following you`,
          createdAt: f.created_at,
        })
      }

      for (const r of reactionsRes.data || []) {
        const handle = profileMap.get(r.user_id) || 'Someone'
        const scoopLabel = getScoopLabel(r.check_ins)
        next.push({
          id: `reaction-${r.id}`,
          type: 'reaction',
          actorId: r.user_id,
          checkInId: r.checkin_id,
          text: `@${handle} reacted 🍦 to ${scoopLabel}`,
          createdAt: r.created_at,
        })
      }

      for (const c of commentsRes.data || []) {
        const handle = profileMap.get(c.user_id) || 'Someone'
        const scoopLabel = getScoopLabel(c.check_ins)
        const commentText = String(c.body || '').trim()
        next.push({
          id: `comment-${c.id}`,
          type: 'comment',
          actorId: c.user_id,
          checkInId: c.checkin_id,
          text: commentText
            ? `@${handle} commented on ${scoopLabel}: "${commentText}"`
            : `@${handle} commented on ${scoopLabel}`,
          createdAt: c.created_at,
        })
      }

      setSocialItems(next)
      setHasMore(
        [followsRes, reactionsRes, commentsRes].some((res) => res.data.length === MAX_PER_TYPE)
      )
    } catch {
      // Keep existing items on transient network errors
    }
  }, [userId, clearedAtStorageKey])

  // One load at a time. Asking during a load runs one more after it, because
  // the load under way may have started before the newest activity.
  const loadSocialNotifications = useCallback(async () => {
    if (!userId) return
    reloadWantedRef.current = true
    if (loadingRef.current) return

    loadingRef.current = true
    setLoading(true)
    while (reloadWantedRef.current) {
      reloadWantedRef.current = false
      await fetchSocialNotifications()
    }
    loadingRef.current = false
    setLoading(false)
  }, [userId, fetchSocialNotifications])

  // Loads on open of the app and on Refresh (button or pull-to-refresh)
  useEffect(() => {
    void loadSocialNotifications()
  }, [loadSocialNotifications, refreshKey])

  // Stays current while the app is on screen, and catches up when you come back to it
  useEffect(() => {
    function refreshIfVisible() {
      if (document.visibilityState === 'visible') void loadSocialNotifications()
    }
    const timer = window.setInterval(refreshIfVisible, REFRESH_INTERVAL_MS)
    document.addEventListener('visibilitychange', refreshIfVisible)
    window.addEventListener('focus', refreshIfVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshIfVisible)
      window.removeEventListener('focus', refreshIfVisible)
    }
  }, [loadSocialNotifications])

  // One distinct notification line per newly unlocked badge, carrying its badge emoji
  const badgeNotifications = useMemo(() => {
    if (!Array.isArray(badgeUnlocks)) return []
    return badgeUnlocks.map((entry, idx) => {
      const unlockKey =
        entry?.unlockKey ||
        entry?.key ||
        `${entry?.id || 'badge'}-${entry?.tierLevel ?? entry?.tier ?? idx}`
      const title = entry?.name || entry?.title || 'Badge'
      const tierLabel =
        entry?.isTiered && entry?.tierLevel
          ? ` (Tier ${entry.tierLevel}/${entry.totalTiers || entry.tierLevel})`
          : typeof entry?.tier === 'number' && entry.tier > 0
            ? ` (Tier ${entry.tier})`
            : ''
      return {
        id: `badge-${unlockKey}`,
        type: 'badge',
        emoji: entry?.emoji || '🏅',
        text: `Unlocked badge: ${title}${tierLabel}`,
        createdAt: entry?.unlockedAt || new Date().toISOString(),
        order: idx,
      }
    })
  }, [badgeUnlocks])

  const visibleNotifications = useMemo(() => {
    const combined = [...badgeNotifications, ...socialItems].filter(
      (n) => !clearedIds.has(n.id) && !isCoveredBy(n, clearedAt)
    )
    return combined.sort(
      (a, b) => toMs(b.createdAt) - toMs(a.createdAt) || (a.order || 0) - (b.order || 0)
    )
  }, [badgeNotifications, socialItems, clearedIds, clearedAt])

  const isRead = useCallback(
    (n) => readIds.has(n.id) || isCoveredBy(n, readAt),
    [readIds, readAt]
  )

  const unreadCount = useMemo(
    () => visibleNotifications.filter((n) => !isRead(n)).length,
    [visibleNotifications, isRead]
  )

  function toggleOpen() {
    setOpenError('')
    if (!open) void loadSocialNotifications()
    setOpen(!open)
  }

  function markAllRead() {
    const nextRead = new Set(readIds)
    for (const n of visibleNotifications) {
      if (n.type === 'badge') nextRead.add(n.id)
    }
    persistReadIds(nextRead)
    persistReadAt(newestSocialTime(socialItems, readAt))
  }

  function clearNotifications() {
    const nextCleared = new Set(clearedIds)
    for (const n of visibleNotifications) {
      if (n.type === 'badge') nextCleared.add(n.id)
    }
    persistClearedIds(nextCleared)
    persistClearedAt(newestSocialTime(socialItems, clearedAt))
    setHasMore(false)
  }

  async function handleItemClick(notif) {
    setOpenError('')
    const nextRead = new Set(readIds)
    nextRead.add(notif.id)
    persistReadIds(nextRead)

    if (notif.type === 'badge' && typeof onOpenBadges === 'function') {
      onOpenBadges()
      setOpen(false)
      return
    }
    if (notif.checkInId && typeof onOpenCheckIn === 'function') {
      const opened = await onOpenCheckIn(notif.checkInId)
      if (opened) setOpen(false)
      else setOpenError("Couldn't open that scoop. Please try again.")
      return
    }
    if (notif.actorId && typeof onSelectUser === 'function') {
      onSelectUser(notif.actorId)
      setOpen(false)
    }
  }

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        aria-label="Notifications"
        onClick={toggleOpen}
        className="relative p-2 rounded-full border border-pink-100 bg-white hover:bg-pink-50 text-gray-700 transition"
      >
        <Bell className="w-4 h-4 text-pink-600" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-pink-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-2xs">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute right-2 sm:right-0 mt-2 w-[calc(100vw-1rem)] sm:w-88 max-w-sm z-[1300] rounded-2xl border border-pink-200 bg-white shadow-xl overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-gray-100 flex items-center justify-between gap-2 bg-pink-50/40">
            <span className="text-xs font-extrabold text-gray-900">
              Notifications{visibleNotifications.length > 0 ? ` (${visibleNotifications.length}${hasMore ? '+' : ''})` : ''}
            </span>
            <div className="flex items-center gap-2.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="text-[11px] font-bold text-pink-600 hover:text-pink-700 flex items-center gap-1"
                >
                  <CheckCheck className="w-3.5 h-3.5" /> Mark read
                </button>
              )}
              {visibleNotifications.length > 0 && (
                <button
                  type="button"
                  onClick={clearNotifications}
                  className="text-[11px] font-bold text-gray-500 hover:text-red-600 flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" /> Clear
                </button>
              )}
            </div>
          </div>

          {openError && (
            <p role="alert" className="px-3.5 py-2 text-[11px] font-semibold text-red-600 bg-red-50">
              {openError}
            </p>
          )}

          <div className="max-h-80 overflow-y-auto divide-y divide-gray-100 text-xs">
            {loading && visibleNotifications.length === 0 ? (
              <div className="p-4 text-center text-gray-400">Loading activity...</div>
            ) : visibleNotifications.length === 0 ? (
              <div className="p-5 text-center text-gray-400">
                You're all caught up. New badges, follows, reactions, and comments will appear here.
              </div>
            ) : (
              visibleNotifications.map((notif) => {
                const isUnread = !isRead(notif)
                return (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => handleItemClick(notif)}
                    className={`w-full text-left px-3.5 py-2.5 hover:bg-pink-50/60 transition flex items-start gap-2.5 ${
                      isUnread ? 'bg-pink-50/35' : 'bg-white'
                    }`}
                  >
                    <span className="mt-0.5 w-7 h-7 rounded-full bg-pink-100 text-pink-600 shrink-0 flex items-center justify-center text-sm">
                      {notif.type === 'badge' && (
                        <span aria-hidden="true">{notif.emoji || '🏅'}</span>
                      )}
                      {notif.type === 'follow' && <UserPlus className="w-3.5 h-3.5" />}
                      {notif.type === 'reaction' && <Heart className="w-3.5 h-3.5" />}
                      {notif.type === 'comment' && <MessageCircle className="w-3.5 h-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`leading-snug ${
                          isUnread ? 'font-bold text-gray-900' : 'font-medium text-gray-600'
                        }`}
                      >
                        {notif.text}
                      </p>
                      {notif.createdAt && (
                        <p className="text-[10px] text-gray-400 mt-0.5">
                          {formatRelativeTime(notif.createdAt)}
                        </p>
                      )}
                    </div>
                    {isUnread && (
                      <span className="mt-1.5 w-2 h-2 rounded-full bg-pink-600 shrink-0" />
                    )}
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}