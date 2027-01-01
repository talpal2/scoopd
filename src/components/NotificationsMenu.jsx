import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bell, BellRing, X, UserPlus, MessageCircle, Tag, CheckCheck, Trash2 } from 'lucide-react'
import ScooperIcon from './ScooperIcon'
import { supabase } from '../lib/supabase'
import { fetchAllByIds } from '../lib/fetchAll'
import {
  EVERYTHING_ID,
  deleteCoveredMarks,
  loadNotificationMarks,
  saveNotificationMarks,
} from '../lib/notificationMarks'
import { leaveSmoothly } from '../lib/leaveSmoothly'

// Newest follows, reactions, comments, and each kind of tag loaded, each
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

function laterOf(a, b) {
  return toMs(b) > toMs(a) ? b : a || ''
}

function newestSocialTime(items) {
  return items.reduce((newest, n) => laterOf(newest, n.createdAt), '')
}

function badgeNotificationId(entry) {
  const unlockKey =
    entry?.unlockKey ||
    entry?.key ||
    `${entry?.id || 'badge'}-${entry?.tierLevel ?? entry?.tier ?? 0}`
  return `badge-${unlockKey}`
}

// Only what the notification line shows, so the saved copy stays small
function toSavedBadge(id, entry) {
  if (!entry) return null
  return {
    unlockKey: id.slice('badge-'.length),
    id: entry.id,
    name: entry.name || entry.title,
    emoji: entry.emoji,
    unlockedAt: entry.unlockedAt,
  }
}

// Adds what other devices have read and cleared. Nothing ever becomes unread again.
function mergeSavedMarks(marks, savedMarks) {
  const everything = savedMarks.get(EVERYTHING_ID)
  const readIds = new Set(marks.readIds)
  const clearedIds = new Set(marks.clearedIds)
  for (const [id, row] of savedMarks) {
    if (id === EVERYTHING_ID) continue
    if (row.read_at) readIds.add(id)
    if (row.cleared_at) clearedIds.add(id)
  }
  return {
    readIds,
    clearedIds,
    readAt: laterOf(marks.readAt, everything?.read_at),
    clearedAt: laterOf(marks.clearedAt, everything?.cleared_at),
  }
}

// What this device knows and the account doesn't yet, such as after going offline
function findUnsavedMarks({ marks, savedMarks, badges, socialItems }) {
  const unsaved = []
  const nowIso = new Date().toISOString()

  const everything = savedMarks.get(EVERYTHING_ID)
  if (
    toMs(marks.readAt) > toMs(everything?.read_at) ||
    toMs(marks.clearedAt) > toMs(everything?.cleared_at)
  ) {
    unsaved.push({ id: EVERYTHING_ID, readAt: marks.readAt, clearedAt: marks.clearedAt })
  }

  const addIfUnsaved = (id, badge) => {
    const saved = savedMarks.get(id)
    const readAt = marks.readIds.has(id) && !saved?.read_at ? nowIso : null
    const clearedAt = marks.clearedIds.has(id) && !saved?.cleared_at ? nowIso : null
    const newBadge = saved?.badge ? null : toSavedBadge(id, badge)
    if (readAt || clearedAt || newBadge) unsaved.push({ id, readAt, clearedAt, badge: newBadge })
  }

  for (const [id, badge] of badges) addIfUnsaved(id, badge)
  for (const n of socialItems) {
    if (!isCoveredBy(n, marks.readAt) && !isCoveredBy(n, marks.clearedAt)) addIfUnsaved(n.id)
  }
  return unsaved
}

// Joins each reaction or comment to its scoop, so only the ones on your own scoops load
const MY_CHECK_IN_JOIN = 'check_ins!inner(user_id, flavor_breakdown, flavors(name))'

function getScoopLabel(checkIn, fallback = 'your scoop') {
  return checkIn?.flavor_breakdown?.items?.[0]?.name || checkIn?.flavors?.name || fallback
}

export default function NotificationsMenu({
  userId,
  refreshKey = 0,
  badgeUnlocks = [],
  phoneNotifications,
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

  // What has been read and cleared. Kept on the device so the number is right
  // immediately and offline, and shared with the account's other devices.
  const [marks, setMarks] = useState(() => ({
    readIds: readIdSetFromStorage(readStorageKey),
    clearedIds: readIdSetFromStorage(clearedStorageKey),
    readAt: readTimeFromStorage(readAtStorageKey),
    clearedAt: readTimeFromStorage(clearedAtStorageKey),
  }))
  const { readIds, clearedIds, readAt, clearedAt } = marks
  const marksRef = useRef(marks)
  const [savedBadges, setSavedBadges] = useState([])
  const promptStorageKey = `scoopd_phone_notifications_prompt_${userId}`
  const [promptClosed, setPromptClosed] = useState(() => Boolean(readTimeFromStorage(promptStorageKey)))
  const loadingRef = useRef(false)
  const reloadWantedRef = useRef(false)

  const menuRef = useRef(null)

  // Badges found on this device, plus those found on the account's other devices
  const badgesById = useMemo(() => {
    const byId = new Map()
    for (const entry of [...(badgeUnlocks || []), ...savedBadges]) {
      const id = badgeNotificationId(entry)
      if (!byId.has(id)) byId.set(id, entry)
    }
    return byId
  }, [badgeUnlocks, savedBadges])
  const badgesByIdRef = useRef(badgesById)
  useEffect(() => {
    badgesByIdRef.current = badgesById
  }, [badgesById])

  const updateMarks = useCallback(
    (nextMarks) => {
      marksRef.current = nextMarks
      setMarks(nextMarks)
      writeIdSetToStorage(readStorageKey, nextMarks.readIds)
      writeIdSetToStorage(clearedStorageKey, nextMarks.clearedIds)
      writeTimeToStorage(readAtStorageKey, nextMarks.readAt)
      writeTimeToStorage(clearedAtStorageKey, nextMarks.clearedAt)
    },
    [readStorageKey, clearedStorageKey, readAtStorageKey, clearedAtStorageKey]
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
      // If these can't load, carry on with what this device remembers
      const savedMarks = await loadNotificationMarks(userId)
      if (savedMarks) {
        updateMarks(mergeSavedMarks(marksRef.current, savedMarks))
        setSavedBadges(Array.from(savedMarks.values(), (row) => row.badge).filter(Boolean))
      }

      const since = marksRef.current.clearedAt
      const onlyUncleared = (query) => (since ? query.gt('created_at', since) : query)

      const [
        followsRes,
        reactionsRes,
        commentsRes,
        tagsRes,
        commentTagsRes,
        mentionsRes,
        commentReactionsRes,
      ] = await Promise.all([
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
        // Only a scoop's owner can add tags, so the owner is who tagged you
        onlyUncleared(
          supabase
            .from('check_in_tags')
            .select(
              'id, checkin_id, created_at, check_ins!inner(user_id, flavor_breakdown, flavors(name))'
            )
            .eq('tagged_user_id', userId)
        )
          .order('created_at', { ascending: false })
          .limit(MAX_PER_TYPE),
        // Not on your own scoops, where the comment itself is already in the list
        onlyUncleared(
          supabase
            .from('comment_tags')
            .select(
              'id, created_at, comments!inner(checkin_id, user_id, body, check_ins!inner(user_id, flavor_breakdown, flavors(name)))'
            )
            .eq('tagged_user_id', userId)
            .neq('comments.check_ins.user_id', userId)
        )
          .order('created_at', { ascending: false })
          .limit(MAX_PER_TYPE),
        // In the scoop's own comment
        onlyUncleared(
          supabase
            .from('check_in_mentions')
            .select(
              'id, checkin_id, created_at, check_ins!inner(user_id, comment, flavor_breakdown, flavors(name))'
            )
            .eq('tagged_user_id', userId)
        )
          .order('created_at', { ascending: false })
          .limit(MAX_PER_TYPE),
        // On comments you wrote, whoever's scoop they're on
        onlyUncleared(
          supabase
            .from('comment_reactions')
            .select('id, user_id, created_at, comments!inner(checkin_id, user_id, body)')
            .eq('comments.user_id', userId)
            .neq('user_id', userId)
        )
          .order('created_at', { ascending: false })
          .limit(MAX_PER_TYPE),
      ])
      const loaded = [
        followsRes,
        reactionsRes,
        commentsRes,
        tagsRes,
        commentTagsRes,
        mentionsRes,
        commentReactionsRes,
      ]

      // Keep the current list if any part failed, rather than showing it half empty
      if (loaded.some((res) => res.error)) return

      const actorIds = new Set()
      for (const f of followsRes.data || []) {
        if (f.follower_id) actorIds.add(f.follower_id)
      }
      for (const r of [...(reactionsRes.data || []), ...(commentReactionsRes.data || [])]) {
        if (r.user_id) actorIds.add(r.user_id)
      }
      for (const c of commentsRes.data || []) {
        if (c.user_id) actorIds.add(c.user_id)
      }
      for (const t of [...(tagsRes.data || []), ...(mentionsRes.data || [])]) {
        if (t.check_ins?.user_id) actorIds.add(t.check_ins.user_id)
      }
      for (const t of commentTagsRes.data || []) {
        if (t.comments?.user_id) actorIds.add(t.comments.user_id)
      }

      const profileMap = new Map()
      if (actorIds.size > 0) {
        const { data: profiles, error } = await fetchAllByIds(Array.from(actorIds), (ids) =>
          supabase.from('profiles').select('id, username, display_name').in('id', ids).order('id')
        )
        if (error) return
        for (const p of profiles || []) {
          const name = p.display_name?.trim() || (p.username ? `@${p.username}` : '')
          if (name) profileMap.set(p.id, name)
        }
      }

      const next = []

      for (const f of followsRes.data || []) {
        const name = profileMap.get(f.follower_id) || 'Someone'
        next.push({
          id: `follow-${f.follower_id}-${f.following_id}-${f.created_at || ''}`,
          type: 'follow',
          actorId: f.follower_id,
          text: `${name} started following you`,
          createdAt: f.created_at,
        })
      }

      for (const r of reactionsRes.data || []) {
        const name = profileMap.get(r.user_id) || 'Someone'
        const scoopLabel = getScoopLabel(r.check_ins)
        next.push({
          id: `reaction-${r.id}`,
          type: 'reaction',
          actorId: r.user_id,
          checkInId: r.checkin_id,
          text: `${name} gave a Scoop! to ${scoopLabel}`,
          createdAt: r.created_at,
        })
      }

      for (const r of commentReactionsRes.data || []) {
        const name = profileMap.get(r.user_id) || 'Someone'
        next.push({
          id: `comment-reaction-${r.id}`,
          type: 'reaction',
          actorId: r.user_id,
          checkInId: r.comments?.checkin_id,
          text: `${name} gave a Scoop! to your comment: "${String(r.comments?.body || '').trim()}"`,
          createdAt: r.created_at,
        })
      }

      for (const c of commentsRes.data || []) {
        const name = profileMap.get(c.user_id) || 'Someone'
        const scoopLabel = getScoopLabel(c.check_ins)
        const commentText = String(c.body || '').trim()
        next.push({
          id: `comment-${c.id}`,
          type: 'comment',
          actorId: c.user_id,
          checkInId: c.checkin_id,
          text: commentText
            ? `${name} commented on ${scoopLabel}: "${commentText}"`
            : `${name} commented on ${scoopLabel}`,
          createdAt: c.created_at,
        })
      }

      const mentionedIn = new Set()
      for (const m of mentionsRes.data || []) {
        mentionedIn.add(m.checkin_id)
        const name = profileMap.get(m.check_ins?.user_id) || 'Someone'
        const scoopLabel = getScoopLabel(m.check_ins, '')
        next.push({
          id: `mention-${m.id}`,
          type: 'tag',
          actorId: m.check_ins?.user_id,
          checkInId: m.checkin_id,
          text: `${name} mentioned you in their scoop${scoopLabel ? ` of ${scoopLabel}` : ''}: "${String(m.check_ins?.comment || '').trim()}"`,
          createdAt: m.created_at,
        })
      }

      for (const t of tagsRes.data || []) {
        // Tagged and mentioned in the same scoop is one notification
        if (mentionedIn.has(t.checkin_id)) continue
        const name = profileMap.get(t.check_ins?.user_id) || 'Someone'
        const scoopLabel = getScoopLabel(t.check_ins, '')
        next.push({
          id: `tag-${t.id}`,
          type: 'tag',
          actorId: t.check_ins?.user_id,
          checkInId: t.checkin_id,
          text: scoopLabel
            ? `${name} tagged you in their scoop of ${scoopLabel}`
            : `${name} tagged you in their scoop`,
          createdAt: t.created_at,
        })
      }

      for (const t of commentTagsRes.data || []) {
        const name = profileMap.get(t.comments?.user_id) || 'Someone'
        const scoopLabel = getScoopLabel(t.comments?.check_ins, 'a scoop')
        next.push({
          id: `comment-tag-${t.id}`,
          type: 'tag',
          actorId: t.comments?.user_id,
          checkInId: t.comments?.checkin_id,
          text: `${name} tagged you in a comment on ${scoopLabel}: "${String(t.comments?.body || '').trim()}"`,
          createdAt: t.created_at,
        })
      }

      setSocialItems(next)
      setHasMore(loaded.some((res) => res.data.length === MAX_PER_TYPE))

      if (savedMarks) {
        await saveNotificationMarks(
          userId,
          findUnsavedMarks({
            marks: marksRef.current,
            savedMarks,
            badges: badgesByIdRef.current,
            socialItems: next,
          })
        )
      }
    } catch {
      // Keep existing items on transient network errors
    }
  }, [userId, updateMarks])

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

  // Loads on open of the app, on pull-to-refresh, and on a new badge
  useEffect(() => {
    void loadSocialNotifications()
  }, [loadSocialNotifications, refreshKey, badgeUnlocks])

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
    return Array.from(badgesById, ([id, entry], idx) => {
      const title = entry?.name || entry?.title || 'Badge'
      return {
        id,
        type: 'badge',
        emoji: entry?.emoji || '🏅',
        text: `Unlocked badge: ${title}`,
        createdAt: entry?.unlockedAt || new Date().toISOString(),
        order: idx,
      }
    })
  }, [badgesById])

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

  const canTurnOnPhone = ['off', 'needs-home-screen'].includes(phoneNotifications.status)

  function closePrompt() {
    setPromptClosed(true)
    writeTimeToStorage(promptStorageKey, new Date().toISOString())
  }

  function toggleOpen() {
    setOpenError('')
    if (!open) void loadSocialNotifications()
    setOpen(!open)
  }

  // Shown on this device at once. If saving fails, the next load tries again.
  async function finishEverything(action) {
    const badgeIds = visibleNotifications.filter((n) => n.type === 'badge').map((n) => n.id)
    const current = marksRef.current
    const nowIso = new Date().toISOString()
    const newest = newestSocialTime(socialItems)
    const nextReadAt = laterOf(current.readAt, newest)
    const nextClearedAt = action === 'clear' ? laterOf(current.clearedAt, newest) : current.clearedAt

    updateMarks({
      readIds: new Set([...current.readIds, ...badgeIds]),
      clearedIds:
        action === 'clear' ? new Set([...current.clearedIds, ...badgeIds]) : current.clearedIds,
      readAt: nextReadAt,
      clearedAt: nextClearedAt,
    })

    const { error } = await saveNotificationMarks(userId, [
      { id: EVERYTHING_ID, readAt: nextReadAt, clearedAt: nextClearedAt },
      ...badgeIds.map((id) => ({
        id,
        readAt: nowIso,
        clearedAt: action === 'clear' ? nowIso : null,
        badge: toSavedBadge(id, badgesById.get(id)),
      })),
    ])
    if (!error) await deleteCoveredMarks(userId)
  }

  function markAllRead() {
    void finishEverything('read')
  }

  function clearNotifications() {
    setHasMore(false)
    void finishEverything('clear')
  }

  async function handleItemClick(notif) {
    setOpenError('')
    if (!isRead(notif)) {
      const current = marksRef.current
      updateMarks({ ...current, readIds: new Set([...current.readIds, notif.id]) })
      void saveNotificationMarks(userId, [
        {
          id: notif.id,
          readAt: new Date().toISOString(),
          badge: toSavedBadge(notif.id, badgesById.get(notif.id)),
        },
      ])
    }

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
        className="relative p-2 rounded-full text-ink hover:bg-white transition"
      >
        <Bell className="w-6 h-6" strokeWidth={1.8} />
        {unreadCount > 0 && (
          <span className="absolute top-0 right-0 min-w-[18px] h-[18px] px-1 rounded-full bg-pink-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-2xs">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div ref={leaveSmoothly} className="menu-pop fixed sm:absolute right-2 sm:right-0 mt-2 w-[calc(100vw-1rem)] sm:w-88 max-w-sm z-[1300] rounded-3xl bg-white shadow-xl ring-1 ring-black/5 overflow-hidden">
          <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between gap-2">
            <span className="text-base font-bold text-ink">
              Notifications{visibleNotifications.length > 0 ? ` (${visibleNotifications.length}${hasMore ? '+' : ''})` : ''}
            </span>
            <div className="flex items-center gap-3.5">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllRead}
                  className="btn-text text-[13px]"
                >
                  <CheckCheck className="w-3.5 h-3.5" /> Mark read
                </button>
              )}
              {visibleNotifications.length > 0 && (
                <button
                  type="button"
                  onClick={clearNotifications}
                  className="flex items-center gap-1 text-[13px] font-medium text-muted hover:text-red-600"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Clear
                </button>
              )}
            </div>
          </div>

          {openError && (
            <p role="alert" className="px-4 py-2 text-[13px] text-red-700 bg-red-50">
              {openError}
            </p>
          )}

          {canTurnOnPhone && !promptClosed && (
            <div className="mx-3 mb-3 flex items-start gap-2.5 rounded-2xl bg-blush px-3 py-3">
              <BellRing className="mt-0.5 h-5 w-5 shrink-0 text-pink-600" strokeWidth={1.8} />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold leading-snug text-ink">
                  Get these even when Scoop&apos;d is closed
                </p>
                {phoneNotifications.status === 'needs-home-screen' ? (
                  <p className="mt-0.5 text-[13px] leading-snug text-muted">
                    On iPhone, add Scoop&apos;d to your Home Screen and open it from there first.
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={phoneNotifications.turnOn}
                    disabled={phoneNotifications.busy}
                    className="btn-text mt-1"
                  >
                    {phoneNotifications.busy ? 'Turning on...' : 'Turn on notifications'}
                  </button>
                )}
                {phoneNotifications.error && (
                  <p role="alert" className="mt-1 text-[13px] text-red-700">
                    {phoneNotifications.error}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Don't show this again"
                onClick={closePrompt}
                className="-mr-1 -mt-1 rounded-full p-1.5 text-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="max-h-96 overflow-y-auto divide-y divide-line text-sm">
            {loading && visibleNotifications.length === 0 ? (
              <div className="p-4 text-center text-muted">Loading activity...</div>
            ) : visibleNotifications.length === 0 ? (
              <div className="p-5 text-center text-muted">
                You're all caught up. New badges, follows, reactions, comments, and tags will appear here.
              </div>
            ) : (
              visibleNotifications.map((notif) => {
                const isUnread = !isRead(notif)
                return (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => handleItemClick(notif)}
                    className={`w-full text-left px-4 py-3 hover:bg-cream transition flex items-start gap-3 ${
                      isUnread ? 'bg-blush' : 'bg-white'
                    }`}
                  >
                    <span className="mt-0.5 w-8 h-8 rounded-full bg-pink-100 text-pink-800 shrink-0 flex items-center justify-center text-sm">
                      {notif.type === 'badge' && (
                        <span aria-hidden="true">{notif.emoji || '🏅'}</span>
                      )}
                      {notif.type === 'follow' && <UserPlus className="w-3.5 h-3.5" />}
                      {notif.type === 'reaction' && <ScooperIcon className="w-4.5 h-4.5" />}
                      {notif.type === 'comment' && <MessageCircle className="w-3.5 h-3.5" />}
                      {notif.type === 'tag' && <Tag className="w-3.5 h-3.5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p
                        className={`leading-snug ${
                          isUnread ? 'font-semibold text-ink' : 'text-muted'
                        }`}
                      >
                        {notif.text}
                      </p>
                      {notif.createdAt && (
                        <p className="text-xs text-muted mt-0.5">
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