import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './lib/supabase'
import { fetchAllByIds, fetchAllRows } from './lib/fetchAll'
import ScoopCard from './components/ScoopCard'
import NotificationsMenu from './components/NotificationsMenu'
import GettingStartedCard from './components/GettingStartedCard'
import WalkthroughTour, { TOUR_STOPS, WalkthroughWelcome } from './components/WalkthroughTour'
import { useWalkthrough } from './lib/useWalkthrough'
import {
  detectNewBadgeUnlocks,
  evaluateBadges,
  getBadgeUnlockKey,
} from './lib/badges'
import {
  computeCheckInBadgeMap,
  syncUserBadgesToSupabase,
} from './lib/badgeAttribution'
import {
  LogOut,
  Plus,
  Users,
  IceCreamCone,
  MapPin,
  User,
  Loader2,
  Award,
  X,
  RefreshCw,
} from 'lucide-react'
import { Analytics } from '@vercel/analytics/react'

const LogScoopModal = lazy(() => import('./components/LogScoopModal'))
const EditCheckInModal = lazy(() => import('./components/EditCheckInModal'))
const FriendsModal = lazy(() => import('./components/FriendsModal'))
const ProfileView = lazy(() => import('./components/ProfileView'))
const NearbyParlorsView = lazy(() => import('./components/NearbyParlorsView'))
const ParlorDetailModal = lazy(() => import('./components/ParlorDetailModal'))

const FEED_PAGE_SIZE = 25
const PULL_THRESHOLD = 72

const CHECK_IN_SELECT = `
  *,
  profiles (username, display_name, avatar_url),
  check_in_tags (
    tagged_user_id,
    profiles (id, username, display_name, avatar_url)
  ),
  flavors (
    name,
    base_style,
    maker_id,
    makers (id, parent_maker_id, name, address, type, city, country, lat, lng)
  ),
  reactions (id, user_id),
  comments (
    id,
    user_id,
    body,
    created_at,
    profiles (username)
  )
`

const OWN_BADGE_CHECK_IN_SELECT = `
  *,
  flavors (
    name,
    base_style,
    maker_id,
    makers (id, parent_maker_id, name, address, type, city, country, lat, lng)
  )
`

function getSeenBadgesStorageKey(userId) {
  return `scoopd_seen_badges_${userId}`
}

function getBadgeHistoryStorageKey(userId) {
  return `scoopd_badge_history_${userId}`
}

function readSeenBadgeKeys(userId) {
  if (!userId) return []
  try {
    const raw = window.localStorage.getItem(getSeenBadgesStorageKey(userId))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeSeenBadgeKeys(userId, keys) {
  if (!userId) return
  try {
    window.localStorage.setItem(
      getSeenBadgesStorageKey(userId),
      JSON.stringify(Array.from(new Set(keys)))
    )
  } catch {
    // Ignore storage quota errors
  }
}

function readBadgeHistory(userId) {
  if (!userId) return []
  try {
    const raw = window.localStorage.getItem(getBadgeHistoryStorageKey(userId))
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeBadgeHistory(userId, entries) {
  if (!userId) return
  try {
    window.localStorage.setItem(
      getBadgeHistoryStorageKey(userId),
      JSON.stringify(entries.slice(0, 100))
    )
  } catch {
    // Ignore storage quota errors
  }
}

function buildCheckInsSignature(rows = []) {
  if (!Array.isArray(rows) || rows.length === 0) return '0'
  const first = rows[0]
  const last = rows[rows.length - 1]
  return `${rows.length}:${first?.id || ''}:${first?.updated_at || first?.created_at || ''}:${last?.id || ''}`
}

export default function App() {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('feed')
  const [viewedUserId, setViewedUserId] = useState(null)
  const [showLogModal, setShowLogModal] = useState(false)
  const [showFriendsModal, setShowFriendsModal] = useState(false)
  const [editingCheckIn, setEditingCheckIn] = useState(null)
  const [selectedCheckInForParlor, setSelectedCheckInForParlor] = useState(null)
  const [openedScoop, setOpenedScoop] = useState(null)

  const {
    showWelcome,
    showChecklist,
    nameSaved,
    markTourSeen,
    closeChecklist,
    markNameSaved,
  } = useWalkthrough(session?.user)
  // The tour stop being shown, or null when the tour is closed
  const [tourStop, setTourStop] = useState(null)
  const [startEditingProfile, setStartEditingProfile] = useState(false)

  const [checkIns, setCheckIns] = useState([])
  const [badgesByCheckInId, setBadgesByCheckInId] = useState({})
  const [loadingFeed, setLoadingFeed] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMoreCheckIns, setHasMoreCheckIns] = useState(true)

  const [refreshing, setRefreshing] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [pullDistance, setPullDistance] = useState(0)
  const pullStartYRef = useRef(null)

  const [followingIds, setFollowingIds] = useState([])
  const [followingLoaded, setFollowingLoaded] = useState(false)
  const [feedTab, setFeedTab] = useState('following')
  const [prefilledMakerName, setPrefilledMakerName] = useState('')
  const [selectedParlor, setSelectedParlor] = useState(null)

  const [myCheckIns, setMyCheckIns] = useState([])
  const [myReactionsGivenCount, setMyReactionsGivenCount] = useState(0)
  const [myCommentsGivenCount, setMyCommentsGivenCount] = useState(0)
  const [badgeContextHydrated, setBadgeContextHydrated] = useState(false)
  const [seenBadgeKeys, setSeenBadgeKeys] = useState([])
  const [badgeBannerQueue, setBadgeBannerQueue] = useState([])
  const [badgeNotificationHistory, setBadgeNotificationHistory] = useState([])

  const prevBadgesRef = useRef(null)
  const checkInsCountRef = useRef(0)
  const badgeContextInFlightRef = useRef(new Map())
  const badgeSyncSigRef = useRef('')
  const badgeSyncInFlightRef = useRef(false)
  const feedBadgeSigRef = useRef('')
  const feedBadgeInFlightRef = useRef(false)
  const hydratedSessionUserRef = useRef('')

  const [isSignUp, setIsSignUp] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [authError, setAuthError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [showRecoveryForm, setShowRecoveryForm] = useState(false)
  const [recoveryEmail, setRecoveryEmail] = useState('')
  const [recoverySubmitting, setRecoverySubmitting] = useState(false)
  const [recoveryError, setRecoveryError] = useState('')
  const [recoveryStatus, setRecoveryStatus] = useState('')
  const [recoveredUsername, setRecoveredUsername] = useState('')

  const [isPasswordRecoveryMode, setIsPasswordRecoveryMode] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordUpdateError, setPasswordUpdateError] = useState('')
  const [passwordUpdateStatus, setPasswordUpdateStatus] = useState('')
  const [updatingPassword, setUpdatingPassword] = useState(false)

  useEffect(() => {
    checkInsCountRef.current = checkIns.length
  }, [checkIns.length])

  const handleMarkBadgesSeen = useCallback(
    (keysToMark) => {
      if (!session?.user?.id || !Array.isArray(keysToMark) || keysToMark.length === 0) return
      setSeenBadgeKeys((prev) => {
        const next = Array.from(new Set([...prev, ...keysToMark]))
        writeSeenBadgeKeys(session.user.id, next)
        return next
      })
    },
    [session?.user?.id]
  )

  const handleBadgesUnlocked = useCallback(
    (unlockedList) => {
      if (!Array.isArray(unlockedList) || unlockedList.length === 0) return
      const nowIso = new Date().toISOString()
      const stamped = unlockedList.map((entry, idx) => ({
        ...entry,
        emoji: entry?.emoji || '🏅',
        unlockKey: getBadgeUnlockKey(entry),
        unlockedAt:
          entry?.unlockedAt || new Date(Date.now() + idx * 1000).toISOString() || nowIso,
      }))

      setBadgeBannerQueue((prev) => {
        const existingKeys = new Set(prev.map((b) => getBadgeUnlockKey(b)))
        const additions = stamped.filter((b) => !existingKeys.has(getBadgeUnlockKey(b)))
        return [...prev, ...additions]
      })

      setBadgeNotificationHistory((prev) => {
        const existingKeys = new Set(prev.map((b) => b.unlockKey || getBadgeUnlockKey(b)))
        const additions = stamped.filter((b) => !existingKeys.has(b.unlockKey))
        if (additions.length === 0) return prev
        const merged = [...additions, ...prev]
        if (session?.user?.id) {
          writeBadgeHistory(session.user.id, merged)
        }
        return merged
      })
    },
    [session?.user?.id]
  )

  const activeBadgeBanner = badgeBannerQueue[0] || null

  const refreshBadgeContext = useCallback(async (userId, { forceSync = false } = {}) => {
    if (!userId) return

    const existingPromise = badgeContextInFlightRef.current.get(userId)
    if (existingPromise) {
      return existingPromise
    }

    const run = (async () => {
      try {
        const [ownScoopsRes, reactionsRes, commentsRes] = await Promise.all([
          fetchAllRows(() =>
            supabase
              .from('check_ins')
              .select(OWN_BADGE_CHECK_IN_SELECT)
              .eq('user_id', userId)
              .order('created_at', { ascending: false })
              .order('id')
          ),
          supabase
            .from('reactions')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId),
          supabase
            .from('comments')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId),
        ])

        if (!ownScoopsRes.error && Array.isArray(ownScoopsRes.data)) {
          setMyCheckIns(ownScoopsRes.data)

          const syncSig = `${userId}:${buildCheckInsSignature(ownScoopsRes.data)}`
          if (
            !badgeSyncInFlightRef.current &&
            (forceSync || badgeSyncSigRef.current !== syncSig)
          ) {
            badgeSyncInFlightRef.current = true
            badgeSyncSigRef.current = syncSig
            void syncUserBadgesToSupabase(userId, ownScoopsRes.data).finally(() => {
              badgeSyncInFlightRef.current = false
            })
          }
        }
        if (!reactionsRes.error && typeof reactionsRes.count === 'number') {
          setMyReactionsGivenCount(reactionsRes.count)
        }
        if (!commentsRes.error && typeof commentsRes.count === 'number') {
          setMyCommentsGivenCount(commentsRes.count)
        }
        setBadgeContextHydrated(true)
      } finally {
        badgeContextInFlightRef.current.delete(userId)
      }
    })()

    badgeContextInFlightRef.current.set(userId, run)
    return run
  }, [])

  const syncFeedBadges = useCallback(
    async (feedRows, fallbackOwnCheckIns = []) => {
      const rows = Array.isArray(feedRows) ? feedRows : []
      if (rows.length === 0) {
        feedBadgeSigRef.current = 'empty'
        setBadgesByCheckInId({})
        return
      }

      const userIds = Array.from(
        new Set(rows.map((r) => r?.user_id).filter(Boolean))
      ).sort()

      const sig = `${session?.user?.id || ''}|${buildCheckInsSignature(rows)}|${buildCheckInsSignature(fallbackOwnCheckIns)}|${userIds.join(',')}|${followingIds.length}|${myReactionsGivenCount}|${myCommentsGivenCount}`
      if (feedBadgeInFlightRef.current || feedBadgeSigRef.current === sig) {
        return
      }

      feedBadgeInFlightRef.current = true
      try {
        const nextMap = {}

        const catalogByKey = new Map()
        const catalogById = new Map()
        const evaluatedCatalog = evaluateBadges({
          checkIns: fallbackOwnCheckIns,
          followingCount: followingIds.length,
          reactionsGivenCount: myReactionsGivenCount,
          commentsGivenCount: myCommentsGivenCount,
        })
        for (const def of evaluatedCatalog) {
          if (def?.key) catalogByKey.set(def.key, def)
          if (def?.id) catalogById.set(def.id, def)
        }

        if (session?.user?.id && fallbackOwnCheckIns.length > 0) {
          const computedMap = computeCheckInBadgeMap(fallbackOwnCheckIns)
          for (const [checkInId, list] of computedMap.entries()) {
            nextMap[checkInId] = list.map((b) => {
              const def = catalogByKey.get(b.key) || catalogById.get(b.id)
              return {
                ...b,
                description: b.description || def?.description || '',
                totalTiers: b.totalTiers ?? def?.totalTiers,
                isTiered: b.isTiered ?? def?.isTiered,
              }
            })
          }
        }

        if (userIds.length > 0) {
          const { data: badgeRows, error } = await fetchAllByIds(userIds, (ids) =>
            supabase
              .from('user_badges')
              .select('id, badge_key, badge_id, tier_level, name, emoji, category, unlocked_checkin_id')
              .in('user_id', ids)
              .not('unlocked_checkin_id', 'is', null)
              .neq('category', 'Social & Community Badges')
              .order('id')
          )

          if (!error && Array.isArray(badgeRows)) {
            for (const row of badgeRows) {
              const cid = row.unlocked_checkin_id
              if (!cid) continue
              nextMap[cid] ??= []
              if (!nextMap[cid].some((b) => b.key === row.badge_key)) {
                const def = catalogByKey.get(row.badge_key) || catalogById.get(row.badge_id)
                nextMap[cid].push({
                  id: row.badge_id,
                  key: row.badge_key,
                  name: row.name,
                  emoji: row.emoji,
                  description: def?.description || '',
                  tierLevel: row.tier_level,
                  totalTiers: def?.totalTiers,
                  isTiered: def?.isTiered,
                  category: row.category,
                })
              }
            }
          }
        }

        feedBadgeSigRef.current = sig
        setBadgesByCheckInId(nextMap)
      } finally {
        feedBadgeInFlightRef.current = false
      }
    },
    [session?.user?.id, followingIds.length, myReactionsGivenCount, myCommentsGivenCount]
  )

  useEffect(() => {
    if (!session?.user?.id) return
    syncFeedBadges(checkIns, myCheckIns)
  }, [session?.user?.id, checkIns, myCheckIns, syncFeedBadges])

  const evaluatedMyBadges = useMemo(() => {
    return evaluateBadges({
      checkIns: myCheckIns,
      followingCount: followingIds.length,
      reactionsGivenCount: myReactionsGivenCount,
      commentsGivenCount: myCommentsGivenCount,
    })
  }, [myCheckIns, followingIds.length, myReactionsGivenCount, myCommentsGivenCount])

  const waitingForFollowing = feedTab === 'following' && !followingLoaded
  const followsNobody = feedTab === 'following' && followingLoaded && followingIds.length === 0

  const seenBadgeSet = useMemo(() => new Set(seenBadgeKeys), [seenBadgeKeys])

  useEffect(() => {
    if (!session?.user?.id || !badgeContextHydrated) return

    if (!prevBadgesRef.current) {
      prevBadgesRef.current = evaluatedMyBadges
      return
    }

    const newlyUnlocked = detectNewBadgeUnlocks(
      prevBadgesRef.current,
      evaluatedMyBadges,
      seenBadgeSet
    )
    prevBadgesRef.current = evaluatedMyBadges

    if (newlyUnlocked.length > 0) {
      handleBadgesUnlocked(newlyUnlocked)
    }
  }, [session?.user?.id, badgeContextHydrated, evaluatedMyBadges, seenBadgeSet, handleBadgesUnlocked])

  const fetchProfile = useCallback(async (userId) => {
    const { data } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
    if (data) setProfile(data)
  }, [])

  const fetchFollowing = useCallback(async (userId) => {
    const { data } = await fetchAllRows(() =>
      supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', userId)
        .order('following_id')
    )
    if (data) {
      setFollowingIds(data.map((row) => row.following_id))
    }
    setFollowingLoaded(true)
  }, [])

  const hydrateUserSession = useCallback(
    (nextSession) => {
      const uid = nextSession?.user?.id
      if (!uid) {
        hydratedSessionUserRef.current = ''
        setProfile(null)
        setFollowingIds([])
        setFollowingLoaded(false)
        setCheckIns([])
        setBadgesByCheckInId({})
        setHasMoreCheckIns(true)
        setViewedUserId(null)
        setSelectedCheckInForParlor(null)
        setOpenedScoop(null)
        setTourStop(null)
        setStartEditingProfile(false)
        setMyCheckIns([])
        setMyReactionsGivenCount(0)
        setMyCommentsGivenCount(0)
        setBadgeContextHydrated(false)
        setSeenBadgeKeys([])
        setBadgeBannerQueue([])
        setBadgeNotificationHistory([])
        prevBadgesRef.current = null
        badgeSyncSigRef.current = ''
        feedBadgeSigRef.current = ''
        return
      }

      if (hydratedSessionUserRef.current === uid) {
        return
      }
      hydratedSessionUserRef.current = uid

      prevBadgesRef.current = null
      badgeSyncSigRef.current = ''
      feedBadgeSigRef.current = ''
      setBadgeContextHydrated(false)
      setSeenBadgeKeys(readSeenBadgeKeys(uid))
      setBadgeNotificationHistory(readBadgeHistory(uid))
      void fetchProfile(uid)
      void fetchFollowing(uid)
      void refreshBadgeContext(uid)
    },
    [fetchProfile, fetchFollowing, refreshBadgeContext]
  )

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      if (!active) return
      setSession(initialSession)
      if (initialSession) {
        hydrateUserSession(initialSession)
      }
      setLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecoveryMode(true)
        setShowRecoveryForm(false)
        setPasswordUpdateError('')
        setPasswordUpdateStatus('')
      }

      setSession(nextSession)
      hydrateUserSession(nextSession)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [hydrateUserSession])

  const fetchCheckIns = useCallback(
    async ({ reset = true, offset = 0 } = {}) => {
      if (!session?.user?.id) return

      if (reset) {
        setLoadingFeed(true)
      } else {
        setLoadingMore(true)
      }

      try {
        let query = supabase
          .from('check_ins')
          .select(CHECK_IN_SELECT)
          .order('created_at', { ascending: false })
          .order('id')

        if (feedTab === 'following') {
          const allowedUserIds = Array.from(new Set([session.user.id, ...followingIds]))
          query = query.in('user_id', allowedUserIds)
        }

        const { data, error } = await query.range(offset, offset + FEED_PAGE_SIZE - 1)

        if (!error && Array.isArray(data)) {
          setCheckIns((prev) => {
            if (reset) return data
            const seen = new Set(prev.map((row) => row.id))
            const nextRows = data.filter((row) => !seen.has(row.id))
            return [...prev, ...nextRows]
          })
          setHasMoreCheckIns(data.length === FEED_PAGE_SIZE)
        }
      } finally {
        setLoadingFeed(false)
        setLoadingMore(false)
      }
    },
    [session?.user?.id, feedTab, followingIds]
  )

  useEffect(() => {
    if (!session?.user?.id) return
    if (feedTab === 'following' && !followingLoaded) return
    void fetchCheckIns({ reset: true, offset: 0 })
  }, [session?.user?.id, feedTab, followingLoaded, fetchCheckIns])

  const refreshFeedFromTop = useCallback(() => {
    if (!session?.user?.id) return Promise.resolve()
    const targetCount = Math.max(FEED_PAGE_SIZE, checkInsCountRef.current)

    void refreshBadgeContext(session.user.id, { forceSync: true })

    const buildQuery = () => {
      const query = supabase
        .from('check_ins')
        .select(CHECK_IN_SELECT)
        .order('created_at', { ascending: false })
        .order('id')

      if (feedTab !== 'following') return query
      const allowedUserIds = Array.from(new Set([session.user.id, ...followingIds]))
      return query.in('user_id', allowedUserIds)
    }

    return fetchAllRows(buildQuery, { limit: targetCount }).then(({ data, error }) => {
      if (!error && Array.isArray(data)) {
        setCheckIns(data)
        setHasMoreCheckIns(data.length === targetCount)
      }
    })
  }, [session?.user?.id, feedTab, followingIds, refreshBadgeContext])

  const handleGlobalRefresh = useCallback(async () => {
    if (refreshing || !session?.user?.id) return
    setRefreshing(true)
    try {
      setRefreshKey((k) => k + 1)
      await Promise.allSettled([
        Promise.resolve(refreshFeedFromTop()),
        fetchProfile(session.user.id),
        fetchFollowing(session.user.id),
      ])
    } finally {
      window.setTimeout(() => setRefreshing(false), 300)
    }
  }, [refreshing, session?.user?.id, refreshFeedFromTop, fetchProfile, fetchFollowing])

  function handleTouchStart(e) {
    if (window.scrollY > 0 || refreshing) return
    if (e.target?.closest?.('[role="dialog"], .fixed.inset-0')) return
    pullStartYRef.current = e.touches[0].clientY
  }

  function handleTouchMove(e) {
    if (pullStartYRef.current === null || refreshing) return
    const delta = e.touches[0].clientY - pullStartYRef.current
    if (delta <= 0 || window.scrollY > 0) {
      setPullDistance(0)
      return
    }
    setPullDistance(Math.min(110, delta * 0.5))
  }

  function handleTouchEnd() {
    if (pullStartYRef.current === null) return
    const shouldRefresh = pullDistance >= PULL_THRESHOLD
    pullStartYRef.current = null
    setPullDistance(0)
    if (shouldRefresh) {
      void handleGlobalRefresh()
    }
  }

  const handleOpenUserProfile = useCallback(
    (targetUserId) => {
      if (!targetUserId || !session?.user?.id) return
      setShowFriendsModal(false)
      setSelectedCheckInForParlor(null)
      setOpenedScoop(null)
      if (targetUserId === session.user.id) {
        setViewedUserId(null)
      } else {
        setViewedUserId(targetUserId)
      }
      setActiveTab('profile')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [session?.user?.id]
  )

  // Opens one scoop on its own, such as from a notification or a profile. Resolves to whether
  // it opened. Pass `badges` when the scoop may be from someone whose badges aren't loaded here.
  const handleOpenCheckIn = useCallback(async (checkInId, badges) => {
    const { data, error } = await supabase
      .from('check_ins')
      .select(CHECK_IN_SELECT)
      .eq('id', checkInId)
      .maybeSingle()
    if (error || !data) return false
    setOpenedScoop(badges ? { ...data, earned_badges: badges } : data)
    return true
  }, [])

  const refreshOpenedScoop = useCallback(
    async (checkInId) => {
      void refreshFeedFromTop()
      const { data, error } = await supabase
        .from('check_ins')
        .select(CHECK_IN_SELECT)
        .eq('id', checkInId)
        .maybeSingle()
      // Leave it closed if it was closed while loading
      if (!error) {
        setOpenedScoop((prev) => {
          if (prev?.id !== checkInId) return prev
          return data && prev.earned_badges
            ? { ...data, earned_badges: prev.earned_badges }
            : data
        })
      }
      // Keep the profile behind the pop-out up to date
      setRefreshKey((k) => k + 1)
    },
    [refreshFeedFromTop]
  )

  function openLogScoop() {
    setPrefilledMakerName('')
    setSelectedParlor(null)
    setShowLogModal(true)
  }

  function openTab(tab) {
    setViewedUserId(null)
    setStartEditingProfile(false)
    setActiveTab(tab)
  }

  function openProfileEditor() {
    openTab('profile')
    setStartEditingProfile(true)
    window.scrollTo({ top: 0 })
  }

  function goToTourStop(index) {
    const { screen } = TOUR_STOPS[index]
    if (screen === 'log') {
      openLogScoop()
    } else {
      setShowLogModal(false)
      openTab(screen)
    }
    window.scrollTo({ top: 0 })
    setTourStop(index)
  }

  const endTour = useCallback(() => {
    setTourStop(null)
    setShowLogModal(false)
    setViewedUserId(null)
    setActiveTab('feed')
    window.scrollTo({ top: 0 })
  }, [])

  async function handleEmailAuth(e) {
    e.preventDefault()
    setAuthError('')
    setSubmitting(true)

    try {
      if (isSignUp) {
        const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
        if (!cleanUsername) throw new Error('Please choose a username (letters, numbers, underscores).')

        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              username: cleanUsername,
              display_name: username.trim(),
            },
          },
        })
        if (error) throw error
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
      }
    } catch (err) {
      setAuthError(err.message)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleAccountRecovery(e) {
    e.preventDefault()
    const cleanEmail = recoveryEmail.trim().toLowerCase()
    if (!cleanEmail) {
      setRecoveryError('Please enter the email address associated with your account.')
      return
    }

    setRecoverySubmitting(true)
    setRecoveryError('')
    setRecoveryStatus('')
    setRecoveredUsername('')

    try {
      const { data: profileMatch } = await supabase
        .from('profiles')
        .select('username')
        .ilike('email', cleanEmail)
        .maybeSingle()

      if (profileMatch?.username) {
        setRecoveredUsername(profileMatch.username)
      }

      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: window.location.origin,
      })
      if (error) throw error

      setEmail(cleanEmail)
      setRecoveryStatus(
        'If an account exists for that email, we sent a password recovery link. Check your inbox (and spam folder).'
      )
    } catch (err) {
      setRecoveryError(err.message || 'Could not send recovery email.')
    } finally {
      setRecoverySubmitting(false)
    }
  }

  async function handleUpdateRecoveredPassword(e) {
    e.preventDefault()
    setPasswordUpdateError('')
    setPasswordUpdateStatus('')

    if (newPassword.length < 6) {
      setPasswordUpdateError('New password must be at least 6 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setPasswordUpdateError('Passwords do not match.')
      return
    }

    setUpdatingPassword(true)
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error

      setPasswordUpdateStatus("Password updated! Redirecting you to Scoop'd!...")
      setNewPassword('')
      setConfirmPassword('')
      setTimeout(() => {
        setIsPasswordRecoveryMode(false)
      }, 900)
    } catch (err) {
      setPasswordUpdateError(err.message || 'Could not update password.')
    } finally {
      setUpdatingPassword(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-amber-50 text-pink-600 font-semibold">
        Loading Scoop&apos;d!...
      </div>
    )
  }

  if (isPasswordRecoveryMode) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-pink-50 via-amber-50 to-white flex flex-col justify-center px-6 py-12">
        <div className="max-w-sm w-full mx-auto bg-white rounded-3xl shadow-lg border border-pink-100 p-7">
          <div className="flex flex-col items-center text-center mb-6">
            <img
              src="/apple-touch-icon.png"
              alt="Scoop'd!"
              className="w-16 h-16 rounded-full object-cover shadow-md border border-pink-100 mb-3"
            />
            <h1 className="text-2xl font-extrabold text-gray-900 tracking-tight">Reset Password</h1>
            <p className="text-sm text-gray-500 mt-1">Choose a new password for your account.</p>
          </div>

          {passwordUpdateError && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {passwordUpdateError}
            </div>
          )}

          {passwordUpdateStatus && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700">
              {passwordUpdateStatus}
            </div>
          )}

          <form onSubmit={handleUpdateRecoveredPassword} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">New Password</label>
              <input
                type="password"
                required
                minLength={6}
                placeholder="••••••••"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Confirm New Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                placeholder="••••••••"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400"
              />
            </div>

            <button
              type="submit"
              disabled={updatingPassword}
              className="w-full py-2.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
            >
              {updatingPassword ? 'Updating...' : 'Save New Password'}
            </button>
          </form>
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-pink-50 via-amber-50 to-white flex flex-col justify-center px-6 py-12">
        <div className="max-w-sm w-full mx-auto bg-white rounded-3xl shadow-lg border border-pink-100 p-7">
          <div className="flex flex-col items-center text-center mb-6">
            <img
              src="/apple-touch-icon.png"
              alt="Scoop'd!"
              className="w-20 h-20 rounded-full object-cover shadow-md border border-pink-100 mb-3"
            />
            <h1 className="text-3xl font-extrabold text-gray-900 tracking-tight">Scoop&apos;d!</h1>
            <p className="text-sm text-gray-500 mt-1">Rate every cone, cup, and pint.</p>
          </div>

          {!isSignUp && showRecoveryForm ? (
            <div>
              <div className="mb-4">
                <h2 className="text-base font-bold text-gray-900">Account Recovery</h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Enter your email address to recover your account and reset your password.
                </p>
              </div>

              {recoveryError && (
                <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {recoveryError}
                </div>
              )}

              {recoveryStatus && (
                <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 space-y-1">
                  <p>{recoveryStatus}</p>
                  {recoveredUsername && (
                    <p className="font-semibold">
                      Username on file: @{recoveredUsername}
                    </p>
                  )}
                </div>
              )}

              <form onSubmit={handleAccountRecovery} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={recoveryEmail}
                    onChange={(e) => setRecoveryEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400"
                  />
                </div>

                <button
                  type="submit"
                  disabled={recoverySubmitting}
                  className="w-full py-2.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
                >
                  {recoverySubmitting ? 'Sending...' : 'Send Recovery Email'}
                </button>
              </form>

              <p className="text-center text-xs text-gray-500 mt-5">
                <button
                  type="button"
                  onClick={() => {
                    setShowRecoveryForm(false)
                    setRecoveryError('')
                    setRecoveryStatus('')
                    setRecoveredUsername('')
                  }}
                  className="text-pink-600 font-semibold hover:underline"
                >
                  Back to Log In
                </button>
              </p>
            </div>
          ) : (
            <>
              {authError && (
                <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {authError}
                </div>
              )}

              <form onSubmit={handleEmailAuth} className="space-y-3">
                {isSignUp && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Username</label>
                    <input
                      type="text"
                      required
                      placeholder="cone_enthusiast"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Email</label>
                  <input
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Password</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400"
                  />
                </div>

                {!isSignUp && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setShowRecoveryForm(true)
                        setRecoveryEmail(email)
                        setRecoveryError('')
                        setRecoveryStatus('')
                        setRecoveredUsername('')
                        setAuthError('')
                      }}
                      className="text-xs font-semibold text-pink-600 hover:underline"
                    >
                      Forgot your Username or Password?
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white font-semibold text-sm shadow-sm transition disabled:opacity-50"
                >
                  {submitting ? 'Please wait...' : isSignUp ? 'Create Account' : 'Log In'}
                </button>
              </form>

              <p className="text-center text-xs text-gray-500 mt-5">
                {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                <button
                  type="button"
                  onClick={() => {
                    setIsSignUp(!isSignUp)
                    setShowRecoveryForm(false)
                    setAuthError('')
                  }}
                  className="text-pink-600 font-semibold hover:underline"
                >
                  {isSignUp ? 'Log In' : 'Sign Up'}
                </button>
              </p>
            </>
          )}
        </div>
      </div>
    )
  }

  const activeProfileId = viewedUserId || session.user.id
  const isViewingOwnProfile = activeProfileId === session.user.id

  // Signing up fills in the username as the name, so that alone doesn't count
  const hasOwnName =
    nameSaved ||
    Boolean(
      profile?.display_name &&
        profile.display_name !== session.user.user_metadata?.display_name &&
        profile.display_name !== profile.username
    )
  const gettingStartedItems = [
    {
      label: 'Add your name',
      hint: "So friends know who's behind the cone",
      done: hasOwnName,
      onOpen: openProfileEditor,
    },
    {
      label: 'Add a picture',
      hint: 'Optional, like sprinkles',
      done: Boolean(profile?.avatar_url),
      onOpen: openProfileEditor,
    },
    {
      label: 'Log your first scoop',
      hint: 'Flavor, place and rating',
      done: myCheckIns.length > 0,
      onOpen: openLogScoop,
    },
    {
      label: 'Follow a fellow scooper',
      hint: 'Their scoops fill your Feed',
      done: followingIds.length > 0,
      onOpen: () => setShowFriendsModal(true),
    },
  ]

  return (
    <div className="min-h-screen bg-amber-50/40 pb-[calc(6.5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-10 bg-white/90 backdrop-blur border-b border-pink-100 px-4 py-2.5 flex items-center justify-between max-w-lg mx-auto">
        <button
          type="button"
          onClick={() => openTab('feed')}
          className="flex items-center focus:outline-none"
          title="Go to Feed"
        >
          <img
            src="/apple-touch-icon.png"
            alt="Scoop'd!"
            className="w-10 h-10 rounded-full object-cover shadow-xs border border-pink-100"
          />
        </button>
        <div className="flex items-center gap-1.5">
          <NotificationsMenu
            key={session.user.id}
            userId={session.user.id}
            refreshKey={refreshKey}
            badgeUnlocks={badgeNotificationHistory}
            onSelectUser={handleOpenUserProfile}
            onOpenCheckIn={handleOpenCheckIn}
            onOpenBadges={() => handleOpenUserProfile(session.user.id)}
          />
          <button
            type="button"
            data-tour="friends"
            onClick={() => setShowFriendsModal(true)}
            title="Fellow Scoopers"
            className="p-2 rounded-full border border-pink-100 bg-pink-50/60 hover:bg-pink-100 text-pink-700"
          >
            <Users className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={openLogScoop}
            className="px-3 py-1.5 rounded-full bg-pink-500 hover:bg-pink-600 text-white text-xs font-bold flex items-center gap-1 shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" /> Log Scoop
          </button>
          <button
            type="button"
            onClick={() => supabase.auth.signOut()}
            title="Log out"
            className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        className="max-w-lg mx-auto p-4 space-y-3"
      >
        {(pullDistance > 8 || refreshing) && (
          <div
            className="flex items-center justify-center overflow-hidden transition-all duration-150"
            style={{ height: refreshing ? 40 : Math.min(48, pullDistance * 0.6) }}
          >
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-pink-200 shadow-xs text-[11px] font-bold text-pink-600">
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>
                {refreshing
                  ? 'Refreshing...'
                  : pullDistance >= PULL_THRESHOLD
                    ? 'Release to refresh'
                    : 'Pull to refresh'}
              </span>
            </div>
          </div>
        )}

        {activeBadgeBanner && (
          <div className="rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-pink-50 to-white p-3.5 shadow-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white border border-amber-200 flex items-center justify-center text-xl shrink-0">
                {activeBadgeBanner.emoji || '🏅'}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-wide text-pink-600 flex items-center gap-1">
                  <Award className="w-3 h-3" />
                  <span>
                    New Badge Unlocked
                    {badgeBannerQueue.length > 1 ? ` (${badgeBannerQueue.length} more)` : ''}
                  </span>
                </p>
                <p className="text-xs font-extrabold text-gray-900 truncate">
                  {activeBadgeBanner.name}
                  {activeBadgeBanner.isTiered
                    ? ` • Tier ${activeBadgeBanner.tierLevel}/${activeBadgeBanner.totalTiers}`
                    : ''}
                </p>
                <p className="text-[11px] text-gray-600 truncate">
                  {activeBadgeBanner.description}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const key = getBadgeUnlockKey(activeBadgeBanner)
                  handleMarkBadgesSeen([key])
                  setBadgeBannerQueue((prev) => prev.slice(1))
                  handleOpenUserProfile(session.user.id)
                }}
                className="px-2.5 py-1.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-[11px] font-bold transition"
              >
                View
              </button>
              <button
                type="button"
                aria-label="Dismiss badge notification"
                onClick={() => {
                  const key = getBadgeUnlockKey(activeBadgeBanner)
                  handleMarkBadgesSeen([key])
                  setBadgeBannerQueue((prev) => prev.slice(1))
                }}
                className="p-1.5 rounded-full text-gray-400 hover:text-gray-700 hover:bg-white/80"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {activeTab === 'feed' && (
          <div className="space-y-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFeedTab('following')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${
                  feedTab === 'following'
                    ? 'bg-pink-500 text-white'
                    : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                }`}
              >
                Following ({followingIds.length})
              </button>
              <button
                type="button"
                onClick={() => setFeedTab('all')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${
                  feedTab === 'all'
                    ? 'bg-pink-500 text-white'
                    : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-50'
                }`}
              >
                Everyone
              </button>
            </div>

            {showChecklist && tourStop === null && badgeContextHydrated && followingLoaded && profile && (
              <GettingStartedCard
                items={gettingStartedItems}
                onClose={closeChecklist}
              />
            )}

            {followsNobody && (
              <div className="bg-white rounded-2xl border border-pink-100 p-6 text-center shadow-sm">
                <p className="text-lg font-bold text-gray-900">Follow friends to fill your feed 🍦</p>
                <p className="text-sm text-gray-500 mt-1">
                  You&apos;re not following anyone yet. Scoops from people you follow will show up here.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFriendsModal(true)}
                    className="px-4 py-2 rounded-full bg-pink-500 hover:bg-pink-600 text-white text-xs font-bold transition"
                  >
                    Find Friends
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedTab('all')}
                    className="px-4 py-2 rounded-full bg-white border border-pink-200 hover:bg-pink-50 text-pink-700 text-xs font-bold transition"
                  >
                    See Everyone&apos;s Scoops
                  </button>
                </div>
              </div>
            )}

            {(loadingFeed || waitingForFollowing) && checkIns.length === 0 ? (
              <div className="bg-white rounded-2xl border border-pink-100 p-6 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-pink-500" />
                <span>Loading scoops...</span>
              </div>
            ) : checkIns.length === 0 ? (
              !followsNobody && (
                <div className="bg-white rounded-2xl border border-pink-100 p-6 text-center shadow-sm">
                  <p className="text-lg font-bold text-gray-900">
                    {feedTab === 'following'
                      ? 'No scoops from your circle yet'
                      : `Ready for your first scoop, ${profile?.display_name || 'Scooper'}? 🍦`}
                  </p>
                  <p className="text-sm text-gray-500 mt-1">
                    {feedTab === 'following'
                      ? 'Tap the fellow scoopers icon in the header to follow friends or switch back to Everyone.'
                      : 'Tap Log Scoop above to add a parlor or brand and rate your first flavor.'}
                  </p>
                </div>
              )
            ) : (
              <>
                {checkIns.map((item) => (
                  <ScoopCard
                    key={item.id}
                    item={item}
                    badgesByCheckInId={badgesByCheckInId}
                    currentUserId={session.user.id}
                    onUpdated={refreshFeedFromTop}
                    onEdit={(target) => setEditingCheckIn(target)}
                    onSelectUser={handleOpenUserProfile}
                    onSelectParlorDetail={(target) => setSelectedCheckInForParlor(target)}
                  />
                ))}

                {hasMoreCheckIns && (
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => fetchCheckIns({ reset: false, offset: checkIns.length })}
                    className="w-full py-2.5 rounded-2xl bg-white border border-pink-200 hover:bg-pink-50 text-pink-700 font-bold text-xs shadow-2xs transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Loading more scoops...</span>
                      </>
                    ) : (
                      <span>Load More Scoops</span>
                    )}
                  </button>
                )}
              </>
            )}
          </div>
        )}

        {activeTab === 'nearby' && (
          <Suspense
            fallback={
              <div className="bg-white rounded-2xl border border-pink-100 p-6 text-center text-xs text-gray-400">
                Loading nearby parlors map...
              </div>
            }
          >
            <NearbyParlorsView
              currentUserId={session.user.id}
              followingIds={followingIds}
              refreshKey={refreshKey}
              onSelectUser={handleOpenUserProfile}
              onSelectParlor={(parlor) => {
                setPrefilledMakerName(parlor.name)
                setSelectedParlor(parlor)
                setShowLogModal(true)
              }}
            />
          </Suspense>
        )}

        {activeTab === 'profile' && (
          <Suspense
            fallback={
              <div className="bg-white rounded-2xl border border-pink-100 p-6 text-center text-xs text-gray-400">
                Loading profile...
              </div>
            }
          >
            <ProfileView
              userId={activeProfileId}
              currentUserId={session.user.id}
              profile={isViewingOwnProfile ? profile : null}
              checkIns={checkIns}
              ownCheckIns={isViewingOwnProfile ? myCheckIns : undefined}
              reactionsGivenCount={isViewingOwnProfile ? myReactionsGivenCount : undefined}
              commentsGivenCount={isViewingOwnProfile ? myCommentsGivenCount : undefined}
              onRefreshBadgeContext={() => refreshBadgeContext(session.user.id)}
              followingIds={followingIds}
              onFollowChange={() => {
                void fetchFollowing(session.user.id)
                void refreshBadgeContext(session.user.id, { forceSync: true })
              }}
              onSelectUser={handleOpenUserProfile}
              onBack={() => {
                setViewedUserId(null)
                setActiveTab('feed')
              }}
              onProfileUpdated={(details) => {
                void fetchProfile(session.user.id)
                if (details?.hasName) markNameSaved()
              }}
              startEditing={startEditingProfile}
              onEditingClosed={() => setStartEditingProfile(false)}
              onReplayTour={() => goToTourStop(0)}
              onOpenFriends={() => setShowFriendsModal(true)}
              onRefreshFeed={refreshFeedFromTop}
              onOpenCheckIn={handleOpenCheckIn}
              seenBadgeKeys={seenBadgeKeys}
              onBadgesUnlocked={handleBadgesUnlocked}
              onMarkBadgesSeen={handleMarkBadgesSeen}
              refreshKey={refreshKey}
            />
          </Suspense>
        )}
      </main>

      <nav className="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-pink-100 z-20 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <div className="max-w-lg mx-auto grid grid-cols-3">
          <button
            type="button"
            onClick={() => openTab('feed')}
            className={`pt-2.5 pb-1.5 flex flex-col items-center justify-center gap-0.5 text-xs font-bold ${
              activeTab === 'feed' ? 'text-pink-600' : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            <IceCreamCone className="w-5 h-5" />
            <span>Feed</span>
          </button>
          <button
            type="button"
            data-tour="nearby-tab"
            onClick={() => openTab('nearby')}
            className={`pt-2.5 pb-1.5 flex flex-col items-center justify-center gap-0.5 text-xs font-bold ${
              activeTab === 'nearby' ? 'text-pink-600' : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            <MapPin className="w-5 h-5" />
            <span>Nearby</span>
          </button>
          <button
            type="button"
            onClick={() => openTab('profile')}
            className={`pt-2.5 pb-1.5 flex flex-col items-center justify-center gap-0.5 text-xs font-bold ${
              activeTab === 'profile' && isViewingOwnProfile
                ? 'text-pink-600'
                : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            <User className="w-5 h-5" />
            <span>My Profile</span>
          </button>
        </div>
      </nav>

      {openedScoop && (
        <ScoopCard
          key={openedScoop.id}
          item={openedScoop}
          popoutOnly
          onClosePopout={() => setOpenedScoop(null)}
          badgesByCheckInId={badgesByCheckInId}
          currentUserId={session.user.id}
          onUpdated={() => void refreshOpenedScoop(openedScoop.id)}
          onEdit={(target) => setEditingCheckIn(target)}
          onSelectUser={handleOpenUserProfile}
          onSelectParlorDetail={(target) => setSelectedCheckInForParlor(target)}
        />
      )}

      {selectedCheckInForParlor && (
        <Suspense fallback={null}>
          <ParlorDetailModal
            checkIn={selectedCheckInForParlor}
            onClose={() => setSelectedCheckInForParlor(null)}
            onSelectUser={handleOpenUserProfile}
            onLogAtParlor={(parlor) => {
              setPrefilledMakerName(parlor.name || '')
              setSelectedParlor(parlor)
              setShowLogModal(true)
            }}
          />
        </Suspense>
      )}

      {showLogModal && (
        <Suspense fallback={null}>
          <LogScoopModal
            userId={session.user.id}
            initialMakerName={prefilledMakerName}
            selectedParlor={selectedParlor}
            onClose={() => {
              setShowLogModal(false)
              setPrefilledMakerName('')
              setSelectedParlor(null)
            }}
            onSaved={refreshFeedFromTop}
          />
        </Suspense>
      )}

      {editingCheckIn && (
        <Suspense fallback={null}>
          <EditCheckInModal
            item={editingCheckIn}
            userId={session.user.id}
            onClose={() => setEditingCheckIn(null)}
            onSaved={refreshFeedFromTop}
          />
        </Suspense>
      )}

      {showFriendsModal && (
        <Suspense fallback={null}>
          <FriendsModal
            userId={session.user.id}
            followingIds={followingIds}
            onFollowChange={() => {
              void fetchFollowing(session.user.id)
              void refreshBadgeContext(session.user.id, { forceSync: true })
            }}
            onSelectUser={handleOpenUserProfile}
            onClose={() => setShowFriendsModal(false)}
          />
        </Suspense>
      )}

      {showWelcome && tourStop === null && (
        <WalkthroughWelcome
          name={profile?.display_name || ''}
          onStart={() => {
            markTourSeen()
            goToTourStop(0)
          }}
          onSkip={markTourSeen}
        />
      )}

      {tourStop !== null && (
        <WalkthroughTour
          stopIndex={tourStop}
          onNext={() =>
            tourStop === TOUR_STOPS.length - 1 ? endTour() : goToTourStop(tourStop + 1)
          }
          onSkip={endTour}
        />
      )}

      <Analytics />
    </div>
  )
}