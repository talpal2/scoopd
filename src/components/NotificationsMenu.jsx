import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bell, Award, UserPlus, Heart, MessageCircle, CheckCheck } from 'lucide-react'
import { supabase } from '../lib/supabase'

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

export default function NotificationsMenu({
  userId,
  badgeUnlocks = [],
  onSelectUser,
  onOpenCheckIn,
  onOpenBadges,
}) {
  const [open, setOpen] = useState(false)
  const [socialItems, setSocialItems] = useState([])
  const [loading, setLoading] = useState(false)
  const [readIds, setReadIds] = useState(() => {
    if (!userId) return new Set()
    try {
      const raw = window.localStorage.getItem(`scoopd_read_notifications_${userId}`)
      const parsed = raw ? JSON.parse(raw) : []
      return new Set(Array.isArray(parsed) ? parsed : [])
    } catch {
      return new Set()
    }
  })

  const menuRef = useRef(null)

  useEffect(() => {
    if (!userId) {
      setReadIds(new Set())
      return
    }
    try {
      const raw = window.localStorage.getItem(`scoopd_read_notifications_${userId}`)
      const parsed = raw ? JSON.parse(raw) : []
      setReadIds(new Set(Array.isArray(parsed) ? parsed : []))
    } catch {
      setReadIds(new Set())
    }
  }, [userId])

  const persistReadIds = useCallback(
    (nextSet) => {
      setReadIds(nextSet)
      if (!userId) return
      try {
        window.localStorage.setItem(
          `scoopd_read_notifications_${userId}`,
          JSON.stringify(Array.from(nextSet).slice(-400))
        )
      } catch {
        // Ignore storage quota errors
      }
    },
    [userId]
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

  const loadSocialNotifications = useCallback(async () => {
    if (!userId) {
      setSocialItems([])
      return
    }

    setLoading(true)
    try {
      const { data: myCheckIns } = await supabase
        .from('check_ins')
        .select('id, flavor_breakdown, flavors(name)')
        .eq('user_id', userId)
        .limit(250)

      const checkInMap = new Map()
      for (const row of myCheckIns || []) {
        const label =
          row?.flavor_breakdown?.items?.[0]?.name ||
          row?.flavors?.name ||
          'your scoop'
        checkInMap.set(row.id, label)
      }
      const myCheckInIds = Array.from(checkInMap.keys())

      const [followsRes, reactionsRes, commentsRes] = await Promise.all([
        supabase
          .from('follows')
          .select('follower_id, following_id, created_at')
          .eq('following_id', userId)
          .order('created_at', { ascending: false })
          .limit(30),
        myCheckInIds.length > 0
          ? supabase
              .from('reactions')
              .select('id, checkin_id, user_id, created_at')
              .in('checkin_id', myCheckInIds)
              .neq('user_id', userId)
              .order('created_at', { ascending: false })
              .limit(40)
          : Promise.resolve({ data: [] }),
        myCheckInIds.length > 0
          ? supabase
              .from('comments')
              .select('id, checkin_id, user_id, body, created_at')
              .in('checkin_id', myCheckInIds)
              .neq('user_id', userId)
              .order('created_at', { ascending: false })
              .limit(40)
          : Promise.resolve({ data: [] }),
      ])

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
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, username, display_name')
          .in('id', Array.from(actorIds))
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
        const scoopLabel = checkInMap.get(r.checkin_id) || 'your scoop'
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
        const scoopLabel = checkInMap.get(c.checkin_id) || 'your scoop'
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
    } catch {
      // Keep existing items on transient network errors
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    loadSocialNotifications()
    if (!userId) return

    const channel = supabase
      .channel(`scoopd-notifications-${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'follows',
          filter: `following_id=eq.${userId}`,
        },
        () => loadSocialNotifications()
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'reactions' },
        () => loadSocialNotifications()
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'comments' },
        () => loadSocialNotifications()
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [userId, loadSocialNotifications])

  // One distinct notification line per newly unlocked badge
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
        text: `Unlocked badge: ${title}${tierLabel}`,
        createdAt: entry?.unlockedAt || new Date().toISOString(),
        order: idx,
      }
    })
  }, [badgeUnlocks])

  const allNotifications = useMemo(() => {
    const combined = [...badgeNotifications, ...socialItems]
    return combined.sort((a, b) => {
      const ta = new Date(a.createdAt || 0).getTime()
      const tb = new Date(b.createdAt || 0).getTime()
      if (tb !== ta) return tb - ta
      return (a.order || 0) - (b.order || 0)
    })
  }, [badgeNotifications, socialItems])

  const unreadCount = useMemo(
    () => allNotifications.filter((n) => !readIds.has(n.id)).length,
    [allNotifications, readIds]
  )

  function markAllRead() {
    const next = new Set(readIds)
    for (const n of allNotifications) {
      next.add(n.id)
    }
    persistReadIds(next)
  }

  function handleItemClick(notif) {
    const next = new Set(readIds)
    next.add(notif.id)
    persistReadIds(next)

    if (notif.type === 'badge' && typeof onOpenBadges === 'function') {
      onOpenBadges()
      setOpen(false)
      return
    }
    if (notif.checkInId && typeof onOpenCheckIn === 'function') {
      onOpenCheckIn(notif.checkInId)
      setOpen(false)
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
        onClick={() => setOpen((prev) => !prev)}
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
          <div className="px-3.5 py-2.5 border-b border-gray-100 flex items-center justify-between bg-pink-50/40">
            <span className="text-xs font-extrabold text-gray-900">Notifications</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-[11px] font-bold text-pink-600 hover:text-pink-700 flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-gray-100 text-xs">
            {loading && allNotifications.length === 0 ? (
              <div className="p-4 text-center text-gray-400">Loading activity...</div>
            ) : allNotifications.length === 0 ? (
              <div className="p-5 text-center text-gray-400">
                No notifications yet. New badges, follows, reactions, and comments will show up here.
              </div>
            ) : (
              allNotifications.map((notif) => {
                const isUnread = !readIds.has(notif.id)
                return (
                  <button
                    key={notif.id}
                    type="button"
                    onClick={() => handleItemClick(notif)}
                    className={`w-full text-left px-3.5 py-2.5 hover:bg-pink-50/60 transition flex items-start gap-2.5 ${
                      isUnread ? 'bg-pink-50/35' : 'bg-white'
                    }`}
                  >
                    <span className="mt-0.5 p-1.5 rounded-full bg-pink-100 text-pink-600 shrink-0">
                      {notif.type === 'badge' && <Award className="w-3.5 h-3.5" />}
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