import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { isCheckInAtHome } from './lib/checkInPlace'
import { readStoredSession, supabase } from './lib/supabase'
import { getSignUpErrorMessage } from './lib/signUpError'
import { fetchAllByIds, fetchAllRows, MAX_ROWS_PER_REQUEST } from './lib/fetchAll'
import { forgetMyLocation } from './lib/myLocation'
import { clearSavedCopies, readSavedCopy, writeSavedCopy } from './lib/savedCopy'
import { preloadable } from './lib/preloadable'
import AuthScreen, { AuthField } from './components/AuthScreen'
import BirthdayPicker from './components/BirthdayPicker'
import { CREATOR_ID } from './constants/creator'
import ScoopCard from './components/ScoopCard'
import NewBadgesBanner from './components/NewBadgesBanner'
import WantToScoopNotice from './components/WantToScoopNotice'
import NotificationsMenu from './components/NotificationsMenu'
import ProfileSettingsMenu from './components/ProfileSettingsMenu'
import PullToRefresh from './components/PullToRefresh'
import NotificationPrompt from './components/NotificationPrompt'
import GettingStartedCard from './components/GettingStartedCard'
import HomeScreenModal from './components/HomeScreenModal'
import WalkthroughTour, { TOUR_STOPS, WalkthroughWelcome } from './components/WalkthroughTour'
import { useWalkthrough } from './lib/useWalkthrough'
import { useWantToScoopList, WantToScoopProvider } from './lib/useWantToScoop'
import { getWantedShop } from './lib/wantToScoop'
import { pausePhoneNotifications, readNotificationTarget } from './lib/phoneNotifications'
import { deleteDeviceMemory, ModerationProvider, useIsAdmin } from './lib/moderation'
import { usePhoneNotifications } from './lib/usePhoneNotifications'
import {
  detectNewBadgeUnlocks,
  evaluateBadges,
  getBadgeAtLevel,
  getBadgeUnlockKey,
} from './lib/badges'
import { formatBirthday, getBirthday } from './lib/birthday'
import {
  computeCheckInBadgeMap,
  syncUserBadgesToSupabase,
} from './lib/badgeAttribution'
import {
  Plus,
  Users,
  IceCreamCone,
  MapPin,
  User,
  Loader2,
} from 'lucide-react'
import { Analytics } from '@vercel/analytics/react'

// These download separately, so the Feed doesn't wait for them. Once it's showing,
// `preloadScreens` gets them all, so they are ready before they're tapped.
const ProfileView = preloadable(() => import('./components/ProfileView'))
const FriendsView = preloadable(() => import('./components/FriendsView'))
const LogScoopModal = preloadable(() => import('./components/LogScoopModal'))
const ParlorDetailModal = preloadable(() => import('./components/ParlorDetailModal'))
const NearbyParlorsView = preloadable(() => import('./components/NearbyParlorsView'))
const EditCheckInModal = preloadable(() => import('./components/EditCheckInModal'))

async function preloadScreens() {
  const screens = [
    ProfileView,
    FriendsView,
    LogScoopModal,
    ParlorDetailModal,
    NearbyParlorsView,
    EditCheckInModal,
  ]
  for (const screen of screens) {
    // If one fails, it is tried again when it's opened
    await screen.preload().catch(() => {})
  }
}

const FEED_PAGE_SIZE = 25

const TAB_TITLES = { feed: 'Feed', nearby: 'Shops', friends: 'Friends', profile: 'Profile' }

const CHECK_IN_SELECT = `
  *,
  profiles (username, display_name, avatar_url),
  check_in_mentions (tagged_user_id, username),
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
    profiles (username),
    comment_tags (tagged_user_id, username),
    comment_reactions (user_id)
  )
`

const OWN_BADGE_CHECK_IN_SELECT = `
  *,
  check_in_tags (tagged_user_id),
  check_in_mentions (tagged_user_id, username),
  flavors (
    name,
    base_style,
    maker_id,
    makers (id, parent_maker_id, name, address, type, city, country, lat, lng)
  )
`

// A badge saved in `user_badges`, as the cards show it
function toCardBadge(row) {
  return {
    id: row.badge_id,
    key: row.badge_key,
    name: row.name,
    emoji: row.emoji,
    tierLevel: row.tier_level,
    category: row.category,
    // The wording for the level they earned, not for the viewer's own level
    ...getBadgeAtLevel(row.badge_id, row.tier_level),
  }
}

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
  // A new date can change which badges a scoop earns
  const dates = rows.flatMap((row) => (row?.had_on ? [row.id, row.had_on, row.had_time] : []))
  return `${rows.length}:${first?.id || ''}:${first?.updated_at || first?.created_at || ''}:${last?.id || ''}:${dates.join()}`
}

function NavButton({ icon: Icon, label, active, tour, onClick }) {
  return (
    <button
      type="button"
      data-tour={tour}
      aria-current={active ? 'page' : undefined}
      onClick={onClick}
      className={`flex min-h-12 flex-col items-center gap-0.5 text-[11px] font-medium ${
        active ? 'text-pink-600' : 'text-muted hover:text-ink'
      }`}
    >
      <Icon className="h-6 w-6" strokeWidth={active ? 2.2 : 1.8} />
      {label}
    </button>
  )
}

export default function App() {
  const [storedSession] = useState(readStoredSession)
  const [session, setSession] = useState(storedSession)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(!storedSession)
  const [activeTab, setActiveTab] = useState('feed')
  const [viewedUserId, setViewedUserId] = useState(null)
  // Where Back goes from someone's profile: 'feed' or 'friends'
  const [profileBackTab, setProfileBackTab] = useState('feed')
  // How far down the Feed and Friends were when last left
  const scrollPlacesRef = useRef({})
  const [showLogModal, setShowLogModal] = useState(false)
  const [editingCheckIn, setEditingCheckIn] = useState(null)
  const [selectedCheckInForParlor, setSelectedCheckInForParlor] = useState(null)
  const [openedScoop, setOpenedScoop] = useState(null)

  const {
    settled: walkthroughSettled,
    showWelcome,
    showChecklist,
    nameSaved,
    homeScreenAdded,
    markTourSeen,
    closeChecklist,
    markNameSaved,
    markHomeScreenAdded,
  } = useWalkthrough(session?.user)
  const [showHomeScreenGuide, setShowHomeScreenGuide] = useState(false)
  // The tour stop being shown, or null when the tour is closed
  const [tourStop, setTourStop] = useState(null)
  // New members get the welcome message first, and the notification question at a later open
  const [welcomedNow, setWelcomedNow] = useState(false)
  const [startEditingProfile, setStartEditingProfile] = useState(false)

  const [checkIns, setCheckIns] = useState([])
  const [badgesByCheckInId, setBadgesByCheckInId] = useState({})
  const [loadingFeed, setLoadingFeed] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMoreCheckIns, setHasMoreCheckIns] = useState(true)

  const [refreshKey, setRefreshKey] = useState(0)
  const wantToScoop = useWantToScoopList(session?.user?.id)
  const reloadWants = wantToScoop.reload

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
  const [badgesToShow, setBadgesToShow] = useState(null) // Scrolls your profile to Award Badges
  const [badgeNotificationHistory, setBadgeNotificationHistory] = useState([])

  const prevBadgesRef = useRef(null)
  const checkInsCountRef = useRef(0)
  const loadedFeedTabRef = useRef('')
  const feedTabRef = useRef('following')
  const feedRequestRef = useRef(0)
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
  const [signUpBirthday, setSignUpBirthday] = useState({ month: 0, day: 0 })
  const [authError, setAuthError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [accountDeleted, setAccountDeleted] = useState(false)

  const [showRecoveryForm, setShowRecoveryForm] = useState(false)
  const [recoveryEmail, setRecoveryEmail] = useState('')
  const [recoverySubmitting, setRecoverySubmitting] = useState(false)
  const [recoveryError, setRecoveryError] = useState('')
  const [recoveryEmailSent, setRecoveryEmailSent] = useState(false)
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

  // All tabs share one page scroll, so each change of screen sets it: the Feed and
  // Friends return to where they were left, everything else starts at the top.
  useLayoutEffect(() => {
    window.scrollTo(0, scrollPlacesRef.current[activeTab] || 0)
  }, [activeTab, viewedUserId])

  const rememberScrollPlace = useCallback(() => {
    if (activeTab === 'feed' || activeTab === 'friends') {
      scrollPlacesRef.current[activeTab] = window.scrollY
    }
  }, [activeTab])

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

  const birthday = getBirthday(session?.user)
  const birthdayRef = useRef(birthday)
  useEffect(() => {
    birthdayRef.current = birthday
  }, [birthday])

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

          const syncSig = `${userId}:${birthdayRef.current}:${buildCheckInsSignature(ownScoopsRes.data)}`
          if (
            !badgeSyncInFlightRef.current &&
            (forceSync || badgeSyncSigRef.current !== syncSig)
          ) {
            badgeSyncInFlightRef.current = true
            badgeSyncSigRef.current = syncSig
            void syncUserBadgesToSupabase(
              userId,
              ownScoopsRes.data,
              birthdayRef.current
            ).finally(() => {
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

  // Saving a birthday can earn its badge for a scoop that's already logged
  const syncedBirthdayRef = useRef(birthday)
  useEffect(() => {
    if (!badgeContextHydrated || syncedBirthdayRef.current === birthday) return
    syncedBirthdayRef.current = birthday
    if (session?.user?.id) void refreshBadgeContext(session.user.id)
  }, [birthday, badgeContextHydrated, session?.user?.id, refreshBadgeContext])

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

      const sig = `${session?.user?.id || ''}|${buildCheckInsSignature(rows)}|${buildCheckInsSignature(fallbackOwnCheckIns)}|${userIds.join(',')}|${birthday}`
      if (feedBadgeInFlightRef.current || feedBadgeSigRef.current === sig) {
        return
      }

      feedBadgeInFlightRef.current = true
      try {
        const nextMap = {}

        if (session?.user?.id && fallbackOwnCheckIns.length > 0) {
          for (const [checkInId, list] of computeCheckInBadgeMap(
            fallbackOwnCheckIns,
            birthday
          )) {
            nextMap[checkInId] = [...list]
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
                nextMap[cid].push(toCardBadge(row))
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
    [session?.user?.id, birthday]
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
      birthday,
    })
  }, [myCheckIns, followingIds.length, myReactionsGivenCount, myCommentsGivenCount, birthday])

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
    if (data && hydratedSessionUserRef.current === userId) {
      setProfile(data)
      writeSavedCopy(userId, 'profile', data)
    }
  }, [])

  const fetchFollowing = useCallback(async (userId) => {
    const { data } = await fetchAllRows(() =>
      supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', userId)
        .order('following_id')
    )
    if (hydratedSessionUserRef.current !== userId) return
    if (data) {
      const ids = data.map((row) => row.following_id)
      // Keeping the same list when nothing changed saves loading the Feed again
      setFollowingIds((prev) => (prev.join() === ids.join() ? prev : ids))
      writeSavedCopy(userId, 'following', ids)
    }
    setFollowingLoaded(true)
  }, [])

  // Shows a feed tab as it was last time, until the newest scoops arrive
  const showSavedFeed = useCallback((userId, tab) => {
    const saved = readSavedCopy(userId, `feed_${tab}`)
    if (!Array.isArray(saved?.rows)) return
    loadedFeedTabRef.current = ''
    setCheckIns(saved.rows)
    setHasMoreCheckIns(saved.hasMore)
  }, [])

  const showFeed = useCallback((userId, tab, rows, hasMore) => {
    if (hydratedSessionUserRef.current !== userId) return
    // Only the first page is saved, so there is more to load if anything was left out
    writeSavedCopy(userId, `feed_${tab}`, {
      rows: rows.slice(0, FEED_PAGE_SIZE),
      hasMore: hasMore || rows.length > FEED_PAGE_SIZE,
    })
    // The other tab may have been opened while this was loading
    if (feedTabRef.current !== tab) return
    loadedFeedTabRef.current = tab
    setCheckIns(rows)
    setHasMoreCheckIns(hasMore)
  }, [])

  function openFeedTab(tab) {
    if (tab === feedTab) return
    feedTabRef.current = tab
    setFeedTab(tab)
    showSavedFeed(session.user.id, tab)
  }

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
        setProfileBackTab('feed')
        scrollPlacesRef.current = {}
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

      const savedProfile = readSavedCopy(uid, 'profile')
      if (savedProfile) setProfile(savedProfile)
      const savedFollowing = readSavedCopy(uid, 'following')
      if (Array.isArray(savedFollowing)) {
        // Lets the Feed load right away instead of after this list
        setFollowingIds(savedFollowing)
        setFollowingLoaded(true)
      }
      showSavedFeed(uid, feedTabRef.current)

      void fetchProfile(uid)
      void fetchFollowing(uid)
      void refreshBadgeContext(uid)
    },
    [fetchProfile, fetchFollowing, refreshBadgeContext, showSavedFeed]
  )

  // Before the first paint, so the saved Feed is the first thing on screen
  useLayoutEffect(() => {
    if (storedSession) hydrateUserSession(storedSession)
  }, [storedSession, hydrateUserSession])

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      if (!active) return
      setSession(initialSession)
      hydrateUserSession(initialSession)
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

      if (event === 'SIGNED_OUT') {
        clearSavedCopies()
        forgetMyLocation()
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

      // The Feed can be asked for again before an earlier answer arrives. Only the last one counts.
      const request = reset ? ++feedRequestRef.current : feedRequestRef.current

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

        // Following someone reloads the same feed, so keep as many scoops as were
        // showing. Otherwise the place left on the Feed could be gone.
        const pageSize =
          reset && loadedFeedTabRef.current === feedTab
            ? Math.min(MAX_ROWS_PER_REQUEST, Math.max(FEED_PAGE_SIZE, checkInsCountRef.current))
            : FEED_PAGE_SIZE

        const { data, error } = await query.range(offset, offset + pageSize - 1)

        if (!error && Array.isArray(data) && request === feedRequestRef.current) {
          const hasMore = data.length === pageSize
          if (reset) {
            showFeed(session.user.id, feedTab, data, hasMore)
          } else if (feedTabRef.current === feedTab) {
            setCheckIns((prev) => {
              const seen = new Set(prev.map((row) => row.id))
              return [...prev, ...data.filter((row) => !seen.has(row.id))]
            })
            setHasMoreCheckIns(hasMore)
          }
        }
      } finally {
        setLoadingFeed(false)
        setLoadingMore(false)
      }
    },
    [session?.user?.id, feedTab, followingIds, showFeed]
  )

  useEffect(() => {
    if (!session?.user?.id) return
    if (feedTab === 'following' && !followingLoaded) return
    void fetchCheckIns({ reset: true, offset: 0 })
  }, [session?.user?.id, feedTab, followingLoaded, fetchCheckIns])

  const feedReady = Boolean(session?.user?.id) && !loadingFeed
  useEffect(() => {
    if (!feedReady) return
    // A moment later, so photos and scrolling go first
    const timer = window.setTimeout(() => void preloadScreens(), 500)
    return () => window.clearTimeout(timer)
  }, [feedReady])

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
        showFeed(session.user.id, feedTab, data, data.length === targetCount)
      }
    })
  }, [session?.user?.id, feedTab, followingIds, refreshBadgeContext, showFeed])

  const handleGlobalRefresh = useCallback(async () => {
    if (!session?.user?.id) return
    setRefreshKey((k) => k + 1)
    await Promise.allSettled([
      refreshFeedFromTop(),
      fetchProfile(session.user.id),
      fetchFollowing(session.user.id),
      reloadWants(),
    ])
  }, [session?.user?.id, refreshFeedFromTop, fetchProfile, fetchFollowing, reloadWants])

  const handleOpenUserProfile = useCallback(
    (targetUserId) => {
      if (!targetUserId || !session?.user?.id) return
      rememberScrollPlace()
      setSelectedCheckInForParlor(null)
      setOpenedScoop(null)
      if (targetUserId === session.user.id) {
        setViewedUserId(null)
        setProfileBackTab('feed')
      } else {
        setViewedUserId(targetUserId)
        // Going from one profile to another keeps the same way back
        if (activeTab !== 'profile') {
          setProfileBackTab(activeTab === 'friends' ? 'friends' : 'feed')
        }
      }
      setActiveTab('profile')
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    [session?.user?.id, activeTab, rememberScrollPlace]
  )

  function closeBadgeBanner() {
    handleMarkBadgesSeen(badgeBannerQueue.map(getBadgeUnlockKey))
    setBadgeBannerQueue([])
  }

  // Opens your profile at Award Badges, with the badges from the pop-up marked "New"
  function openMyBadges() {
    handleOpenUserProfile(session.user.id)
    setBadgesToShow({ newKeys: badgeBannerQueue.map(getBadgeUnlockKey) })
    closeBadgeBanner()
  }

  // Opens one scoop on its own, such as from a notification or a profile. Resolves to whether
  // it opened. Pass `badges` when the scoop may be from someone whose badges aren't loaded here,
  // and `preview` when most of the scoop is already loaded, to open it before the rest arrives.
  const handleOpenCheckIn = useCallback(async (checkInId, badges, preview) => {
    const withBadges = (scoop) => (badges ? { ...scoop, earned_badges: badges } : scoop)
    if (preview) setOpenedScoop(withBadges(preview))

    const { data, error } = await supabase
      .from('check_ins')
      .select(CHECK_IN_SELECT)
      .eq('id', checkInId)
      .maybeSingle()
    if (error || !data) return Boolean(preview)
    // Leave it closed if it was closed while loading
    setOpenedScoop((prev) => {
      if (preview && prev?.id !== checkInId) return prev
      // Badges can arrive before the rest of the scoop
      if (!badges && prev?.id === checkInId && prev.earned_badges) {
        return { ...data, earned_badges: prev.earned_badges }
      }
      return withBadges(data)
    })
    return true
  }, [])

  // Opens a scoop from a shop's page, on top of it. The scoop can be anyone's, so its badges
  // may not be loaded here.
  const handleOpenShopScoop = useCallback(
    async (row) => {
      void handleOpenCheckIn(row.id, undefined, { ...row, check_in_tags: [] })
      if (row.user_id === session?.user?.id) return

      const { data } = await supabase
        .from('user_badges')
        .select('badge_key, badge_id, tier_level, name, emoji, category')
        .eq('unlocked_checkin_id', row.id)
        .order('id')
      if (!data?.length) return
      const badges = data.map(toCardBadge)
      setOpenedScoop((prev) => (prev?.id === row.id ? { ...prev, earned_badges: badges } : prev))
    },
    [handleOpenCheckIn, session?.user?.id]
  )

  // Going back to the shop a scoop was opened from only closes the scoop
  const handleSelectShop = useCallback((target) => {
    setSelectedCheckInForParlor((prev) =>
      prev &&
      prev.flavors?.maker_id === target.flavors?.maker_id &&
      isCheckInAtHome(prev) === isCheckInAtHome(target)
        ? prev
        : target
    )
  }, [])

  const phoneNotifications = usePhoneNotifications(session?.user?.id)

  async function logOut() {
    // While still logged in, because removing this device needs the login
    await pausePhoneNotifications()
    await supabase.auth.signOut()
  }

  // After "Delete my account": the login no longer exists, so this only tidies the device
  async function leaveDeletedAccount() {
    const userId = session.user.id
    await pausePhoneNotifications()
    await supabase.auth.signOut({ scope: 'local' })
    deleteDeviceMemory(userId)
    setAccountDeleted(true)
  }

  // After someone was blocked or their account deleted: takes them off the screen at once,
  // and loads everything again. Kept in a ref so the cards aren't redrawn with every change here.
  const isAdmin = useIsAdmin(session?.user?.id)
  const memberGoneRef = useRef(null)
  useEffect(() => {
    memberGoneRef.current = (memberId) => {
      clearSavedCopies()
      setOpenedScoop(null)
      setCheckIns((prev) => prev.filter((row) => row.user_id !== memberId))
      if (activeTab === 'profile' && viewedUserId === memberId) openTab(profileBackTab)
      void handleGlobalRefresh()
    }
  })
  const moderation = useMemo(
    () => ({ isAdmin, onMemberGone: (memberId) => memberGoneRef.current?.(memberId) }),
    [isAdmin]
  )

  // Opens what a tapped notification is about: from the address when the tap
  // started the app, or from public/sw.js when the app was already open.
  useEffect(() => {
    if (!session?.user?.id) return

    function openTarget(url) {
      const target = readNotificationTarget(url)
      if (target?.checkInId) void handleOpenCheckIn(target.checkInId)
      else if (target?.userId) handleOpenUserProfile(target.userId)
      return Boolean(target)
    }
    function handleMessage(event) {
      if (event.data?.type === 'open-notification') openTarget(event.data.url)
    }

    if (openTarget(window.location.href)) {
      window.history.replaceState(null, '', window.location.pathname)
    }
    navigator.serviceWorker?.addEventListener('message', handleMessage)
    return () => navigator.serviceWorker?.removeEventListener('message', handleMessage)
  }, [session?.user?.id, handleOpenCheckIn, handleOpenUserProfile])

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

  // Friends stays loaded behind a profile opened from it, so Back returns to the same
  // search and place
  const friendsStaysOpen = activeTab === 'profile' && profileBackTab === 'friends'

  function openLogScoop() {
    setPrefilledMakerName('')
    setSelectedParlor(null)
    setShowLogModal(true)
  }

  // Log a Scoop, already filled in from the Want to Scoop list
  function logWant(want) {
    setPrefilledMakerName(want.shop_name)
    setSelectedParlor({
      ...getWantedShop(want),
      flavor_name: want.flavor_name,
      is_at_home: want.shop_type === 'packaged_brand',
    })
    setShowLogModal(true)
  }

  function openWantedShop(want) {
    setSelectedCheckInForParlor({
      id: `want-${want.id}`,
      flavors: { maker_id: want.maker_id, makers: getWantedShop(want) },
    })
  }

  // A shop that isn't from a scoop. Without an `id`, nobody has logged there yet.
  function openShop(shop) {
    setSelectedCheckInForParlor({
      id: `shop-${shop.id || `${shop.name}-${shop.lat}-${shop.lng}`}`,
      flavors: { maker_id: shop.id, makers: shop },
    })
  }

  function openTab(tab) {
    rememberScrollPlace()
    setViewedUserId(null)
    setProfileBackTab('feed')
    setStartEditingProfile(false)
    setBadgesToShow(null)
    setActiveTab(tab)
  }

  // Friends opens fresh at the top, unless it is still open behind someone's profile
  function openFriends() {
    if (activeTab !== 'friends' && !friendsStaysOpen) scrollPlacesRef.current.friends = 0
    openTab('friends')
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
      scrollPlacesRef.current = {}
    }
    window.scrollTo({ top: 0 })
    setTourStop(index)
  }

  const endTour = useCallback(() => {
    setTourStop(null)
    setShowLogModal(false)
    setViewedUserId(null)
    setProfileBackTab('feed')
    scrollPlacesRef.current = {}
    setActiveTab('feed')
    window.scrollTo({ top: 0 })
  }, [])

  async function handleEmailAuth(e) {
    e.preventDefault()
    setAuthError('')
    setAccountDeleted(false)
    setSubmitting(true)

    try {
      if (isSignUp) {
        const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
        if (!cleanUsername) throw new Error('Please choose a username (letters, numbers, underscores).')
        const { month, day } = signUpBirthday
        if (Boolean(month) !== Boolean(day)) {
          throw new Error('Pick both a month and a day for your birthday, or neither.')
        }

        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              username: cleanUsername,
              display_name: username.trim(),
              ...(month ? { birthday: formatBirthday(month, day) } : {}),
            },
          },
        })
        if (error) throw new Error(await getSignUpErrorMessage(error, cleanUsername))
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
    setRecoveryEmailSent(false)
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
      setRecoveryEmailSent(true)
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
      <div className="flex min-h-dvh items-center justify-center bg-cream">
        <img
          src="/logo.svg"
          alt="Loading Scoop'd!"
          className="h-24 w-24 rounded-full object-cover shadow-xs motion-safe:animate-pulse"
        />
      </div>
    )
  }

  if (isPasswordRecoveryMode) {
    return (
      <AuthScreen title="Reset password" subtitle="Choose a new password for your account.">
        <form onSubmit={handleUpdateRecoveredPassword} className="space-y-4">
          {passwordUpdateError && (
            <p role="alert" className="notice-error">
              {passwordUpdateError}
            </p>
          )}
          {passwordUpdateStatus && (
            <p role="status" className="notice-success">
              {passwordUpdateStatus}
            </p>
          )}

          <AuthField
            label="New password"
            type="password"
            autoComplete="new-password"
            minLength={6}
            placeholder="At least 6 characters"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <AuthField
            label="Type it again"
            type="password"
            autoComplete="new-password"
            minLength={6}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />

          <button
            type="submit"
            disabled={updatingPassword}
            className="btn-primary mt-2 h-12 w-full text-base"
          >
            {updatingPassword ? 'Saving...' : 'Save new password'}
          </button>
        </form>
      </AuthScreen>
    )
  }

  if (!session && !isSignUp && showRecoveryForm) {
    return (
      <AuthScreen
        title="Forgot something?"
        subtitle="Enter your email to get back in."
      >
        <form onSubmit={handleAccountRecovery} className="space-y-4">
          {recoveryError && (
            <p role="alert" className="notice-error">
              {recoveryError}
            </p>
          )}
          {recoveryEmailSent && (
            <div role="status" className="notice-success space-y-1">
              <p className="text-base font-bold">Check your spam folder!</p>
              <p>
                Our reset emails often land there. Look for "Reset your Scoop'd password" from
                Scoop'd!
              </p>
              <p>
                If there's an account for that email, the link should arrive in a few minutes.
              </p>
              {recoveredUsername && (
                <p className="font-semibold">Username on file: @{recoveredUsername}</p>
              )}
            </div>
          )}

          <AuthField
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={recoveryEmail}
            onChange={(e) => setRecoveryEmail(e.target.value)}
          />

          <button
            type="submit"
            disabled={recoverySubmitting}
            className="btn-primary mt-2 h-12 w-full text-base"
          >
            {recoverySubmitting ? 'Sending...' : 'Send recovery email'}
          </button>
        </form>

        <p className="mt-6 text-center">
          <button
            type="button"
            onClick={() => {
              setShowRecoveryForm(false)
              setRecoveryError('')
              setRecoveryEmailSent(false)
              setRecoveredUsername('')
            }}
            className="btn-text py-1 text-[15px]"
          >
            Back to log in
          </button>
        </p>
      </AuthScreen>
    )
  }

  if (!session) {
    return (
      <AuthScreen title="Scoop'd!" subtitle="Rate every cone, cup, and pint.">
        <form onSubmit={handleEmailAuth} className="space-y-4">
          {accountDeleted && !authError && (
            <p role="status" className="notice-success">
              Your account was deleted. Thanks for scooping with us!
            </p>
          )}
          {authError && (
            <p role="alert" className="notice-error">
              {authError}
            </p>
          )}

          {isSignUp && (
            <AuthField
              label="Username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="cone_enthusiast"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          )}
          <AuthField
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <AuthField
            label="Password"
            type="password"
            autoComplete={isSignUp ? 'new-password' : 'current-password'}
            minLength={6}
            placeholder={isSignUp ? 'At least 6 characters' : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {isSignUp && (
            <div>
              <span className="field-label mb-1.5">Birthday (optional) 🎂</span>
              <BirthdayPicker
                value={signUpBirthday}
                onChange={setSignUpBirthday}
                className="field h-12 bg-white shadow-xs"
              />
              <p className="mt-1.5 text-[13px] leading-snug text-muted">
                Other members can&apos;t see your birthday
              </p>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary mt-2 h-12 w-full text-base"
          >
            {submitting ? 'Please wait...' : isSignUp ? 'Create account' : 'Log in'}
          </button>
        </form>

        {!isSignUp && (
          <p className="mt-4 text-center">
            <button
              type="button"
              onClick={() => {
                setShowRecoveryForm(true)
                setRecoveryEmail(email)
                setRecoveryError('')
                setRecoveryEmailSent(false)
                setRecoveredUsername('')
                setAuthError('')
              }}
              className="py-1 text-sm text-muted hover:text-ink"
            >
              Forgot your username or password?
            </button>
          </p>
        )}

        <p className="mt-8 text-center text-[15px] text-muted">
          {isSignUp ? 'Already have an account?' : 'New here?'}{' '}
          <button
            type="button"
            onClick={() => {
              setIsSignUp(!isSignUp)
              setShowRecoveryForm(false)
              setAuthError('')
            }}
            className="btn-text py-1 text-[15px]"
          >
            {isSignUp ? 'Log in' : 'Create an account'}
          </button>
        </p>
      </AuthScreen>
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
      // Everyone starts out following the creator, so that alone doesn't count
      done: followingIds.some((id) => id !== CREATOR_ID),
      onOpen: openFriends,
    },
    {
      label: "Add Scoop'd! to your Home Screen",
      hint: 'One tap and it opens like an app',
      done: homeScreenAdded,
      onOpen: () => setShowHomeScreenGuide(true),
    },
  ]

  return (
    <ModerationProvider value={moderation}>
    <WantToScoopProvider value={wantToScoop}>
    <div className="min-h-screen bg-cream pb-[calc(7rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-10 bg-cream/95 backdrop-blur px-5 h-[calc(3.5rem+env(safe-area-inset-top))] pt-[env(safe-area-inset-top)] flex items-center justify-between max-w-lg mx-auto">
        <button
          type="button"
          onClick={() => openTab('feed')}
          className="rounded-full"
          title="Go to Feed"
        >
          <img
            src="/logo.svg"
            alt="Scoop'd!"
            className="w-9 h-9 rounded-full object-cover"
          />
        </button>
        <h1
          key={activeTab}
          className="screen-in ml-2.5 flex-1 text-xl font-bold text-ink"
        >
          {TAB_TITLES[activeTab]}
        </h1>
        <div className="flex items-center">
          <NotificationsMenu
            key={session.user.id}
            userId={session.user.id}
            refreshKey={refreshKey}
            badgeUnlocks={badgeNotificationHistory}
            phoneNotifications={phoneNotifications}
            onSelectUser={handleOpenUserProfile}
            onOpenCheckIn={handleOpenCheckIn}
            onOpenBadges={openMyBadges}
          />
          {activeTab === 'profile' && isViewingOwnProfile && (
            <ProfileSettingsMenu
              userId={session.user.id}
              phoneNotifications={phoneNotifications}
              onLogOut={logOut}
              onAccountDeleted={leaveDeletedAccount}
              onContentChanged={handleGlobalRefresh}
            />
          )}
        </div>
      </header>

      <PullToRefresh onRefresh={handleGlobalRefresh} />

      <main className="max-w-lg mx-auto px-3 pt-1 pb-4 space-y-3">
        <NewBadgesBanner
          badges={badgeBannerQueue}
          onOpen={openMyBadges}
          onClose={closeBadgeBanner}
        />

        {activeTab === 'feed' && (
          <div className="screen-in space-y-3">
            <div className="flex gap-1">
              {[
                { id: 'following', label: 'Following' },
                { id: 'all', label: 'Everyone' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={feedTab === tab.id}
                  onClick={() => openFeedTab(tab.id)}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                    feedTab === tab.id ? 'bg-[#4a1530] text-white' : 'text-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Two names for the same fade, so it plays again on each switch without redrawing the cards */}
            <div className={`space-y-3 ${feedTab === 'all' ? 'screen-in-again' : 'screen-in'}`}>
              {showChecklist && tourStop === null && badgeContextHydrated && followingLoaded && profile && (
                <GettingStartedCard
                  items={gettingStartedItems}
                  onClose={closeChecklist}
                />
              )}

              {followsNobody && (
                <div className="bg-white rounded-[20px] p-6 text-center shadow-xs">
                  <p className="text-lg font-bold text-gray-900">Follow friends to fill your feed 🍦</p>
                  <p className="text-sm text-gray-500 mt-1">
                    You&apos;re not following anyone yet. Scoops from people you follow will show up here.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={openFriends}
                      className="px-4 py-2 rounded-full bg-pink-500 hover:bg-pink-600 text-white text-xs font-bold transition"
                    >
                      Find Friends
                    </button>
                    <button
                      type="button"
                      onClick={() => openFeedTab('all')}
                      className="px-4 py-2 rounded-full bg-white border border-pink-200 hover:bg-pink-50 text-pink-700 text-xs font-bold transition"
                    >
                      See Everyone&apos;s Scoops
                    </button>
                  </div>
                </div>
              )}

              {(loadingFeed || waitingForFollowing) && checkIns.length === 0 ? (
                <div className="bg-white rounded-[20px] p-6 text-center text-sm text-muted shadow-xs flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-pink-500" />
                  <span>Loading scoops...</span>
                </div>
              ) : checkIns.length === 0 ? (
                !followsNobody && (
                  <div className="bg-white rounded-[20px] p-6 text-center shadow-xs">
                    <p className="text-lg font-bold text-gray-900">
                      {feedTab === 'following'
                        ? 'No scoops from your circle yet'
                        : `Ready for your first scoop, ${profile?.display_name || 'Scooper'}? 🍦`}
                    </p>
                    <p className="text-sm text-gray-500 mt-1">
                      {feedTab === 'following'
                        ? 'Tap Friends below to follow people, or switch to Everyone.'
                        : 'Tap the + below to pick a shop and rate your first flavor.'}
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
                      onEdit={setEditingCheckIn}
                      onSelectUser={handleOpenUserProfile}
                      onSelectParlorDetail={setSelectedCheckInForParlor}
                    />
                  ))}

                  {hasMoreCheckIns && (
                    <button
                      type="button"
                      disabled={loadingMore}
                      onClick={() => fetchCheckIns({ reset: false, offset: checkIns.length })}
                      className="w-full py-3 rounded-full bg-white hover:bg-blush text-berry font-semibold text-sm shadow-xs transition flex items-center justify-center gap-1.5 disabled:opacity-50"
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
          </div>
        )}

        {activeTab === 'nearby' && (
          <div className="screen-in">
            <Suspense
              fallback={
                <div className="bg-white rounded-[20px] p-6 text-center text-sm text-muted shadow-xs">
                  Loading the map of nearby shops...
                </div>
              }
            >
              <NearbyParlorsView
                userId={session.user.id}
                onOpenShop={openShop}
                refreshKey={refreshKey}
                onSelectParlor={(parlor) => {
                  setPrefilledMakerName(parlor.name)
                  setSelectedParlor(parlor)
                  setShowLogModal(true)
                }}
              />
            </Suspense>
          </div>
        )}

        {(activeTab === 'friends' || friendsStaysOpen) && (
          <div hidden={activeTab !== 'friends'} className="screen-in">
            <Suspense
              fallback={
                <div className="bg-white rounded-[20px] p-6 text-center text-sm text-muted shadow-xs">
                  Loading scoopers...
                </div>
              }
            >
              <FriendsView
                userId={session.user.id}
                followingIds={followingIds}
                onFollowChange={() => {
                  void fetchFollowing(session.user.id)
                  void refreshBadgeContext(session.user.id, { forceSync: true })
                }}
                onSelectUser={handleOpenUserProfile}
                refreshKey={refreshKey}
              />
            </Suspense>
          </div>
        )}

        {activeTab === 'profile' && (
          <div key={activeProfileId} className="screen-in">
            <Suspense
              fallback={
                <div className="bg-white rounded-[20px] p-6 text-center text-sm text-muted shadow-xs">
                  Loading profile...
                </div>
              }
            >
              <ProfileView
                key={activeProfileId}
                userId={activeProfileId}
                currentUserId={session.user.id}
                profile={isViewingOwnProfile ? profile : null}
                checkIns={checkIns}
                ownCheckIns={isViewingOwnProfile ? myCheckIns : undefined}
                reactionsGivenCount={isViewingOwnProfile ? myReactionsGivenCount : undefined}
                commentsGivenCount={isViewingOwnProfile ? myCommentsGivenCount : undefined}
                birthday={isViewingOwnProfile ? birthday : null}
                onRefreshBadgeContext={() => refreshBadgeContext(session.user.id)}
                followingIds={followingIds}
                onFollowChange={() => {
                  void fetchFollowing(session.user.id)
                  void refreshBadgeContext(session.user.id, { forceSync: true })
                }}
                onSelectUser={handleOpenUserProfile}
                onBack={() => openTab(profileBackTab)}
                backLabel={profileBackTab === 'friends' ? 'Back to Friends' : 'Back to Feed'}
                onProfileUpdated={(details) => {
                  if (details?.hasName) markNameSaved()
                  return fetchProfile(session.user.id)
                }}
                onLogWant={logWant}
                onOpenWantedShop={openWantedShop}
                startEditing={startEditingProfile}
                onEditingClosed={() => setStartEditingProfile(false)}
                onShowTour={() => goToTourStop(0)}
                onRefreshFeed={refreshFeedFromTop}
                onOpenCheckIn={handleOpenCheckIn}
                seenBadgeKeys={seenBadgeKeys}
                onBadgesUnlocked={handleBadgesUnlocked}
                onMarkBadgesSeen={handleMarkBadgesSeen}
                badgesToShow={isViewingOwnProfile ? badgesToShow : null}
                onBadgesShown={() => setBadgesToShow(null)}
                refreshKey={refreshKey}
              />
            </Suspense>
          </div>
        )}
      </main>

      <nav className="fixed bottom-0 inset-x-0 z-20 bg-white shadow-[0_-1px_0_var(--color-line)] pb-[max(0.875rem,env(safe-area-inset-bottom))]">
        <div className="max-w-lg mx-auto grid grid-cols-5 items-start pt-2.5">
          <NavButton
            icon={IceCreamCone}
            label="Feed"
            active={activeTab === 'feed'}
            onClick={() => openTab('feed')}
          />
          <NavButton
            icon={MapPin}
            label="Shops"
            tour="nearby-tab"
            active={activeTab === 'nearby'}
            onClick={() => openTab('nearby')}
          />
          <button
            type="button"
            aria-label="Log a scoop"
            title="Log a scoop"
            onClick={openLogScoop}
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-pink-600 text-white transition hover:bg-pink-700"
          >
            <Plus className="h-6 w-6" strokeWidth={2.4} />
          </button>
          <NavButton
            icon={Users}
            label="Friends"
            tour="friends"
            active={activeTab === 'friends'}
            onClick={openFriends}
          />
          <NavButton
            icon={User}
            label="Profile"
            active={activeTab === 'profile' && isViewingOwnProfile}
            onClick={() => openTab('profile')}
          />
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
          onSelectParlorDetail={handleSelectShop}
        />
      )}

      {selectedCheckInForParlor && (
        <Suspense fallback={null}>
          <ParlorDetailModal
            key={selectedCheckInForParlor.id}
            checkIn={selectedCheckInForParlor}
            currentUserId={session.user.id}
            onClose={() => setSelectedCheckInForParlor(null)}
            onSelectUser={handleOpenUserProfile}
            onOpenCheckIn={handleOpenShopScoop}
            refreshKey={refreshKey}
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
            onSaved={() => {
              // Keep the shop's page behind the edited scoop up to date
              if (selectedCheckInForParlor) setRefreshKey((k) => k + 1)
              return refreshFeedFromTop()
            }}
          />
        </Suspense>
      )}

      {showWelcome && tourStop === null && (
        <WalkthroughWelcome
          name={profile?.display_name || ''}
          onStart={() => {
            setWelcomedNow(true)
            markTourSeen()
            goToTourStop(0)
          }}
          onSkip={() => {
            setWelcomedNow(true)
            markTourSeen()
          }}
        />
      )}

      {showHomeScreenGuide && (
        <HomeScreenModal
          onAdded={() => {
            markHomeScreenAdded()
            setShowHomeScreenGuide(false)
          }}
          onClose={() => setShowHomeScreenGuide(false)}
        />
      )}

      {phoneNotifications.shouldAsk &&
        walkthroughSettled &&
        !showWelcome &&
        !welcomedNow &&
        tourStop === null &&
        !openedScoop &&
        !showLogModal &&
        !showHomeScreenGuide &&
        !editingCheckIn &&
        !selectedCheckInForParlor && <NotificationPrompt phoneNotifications={phoneNotifications} />}

      {tourStop !== null && (
        <WalkthroughTour
          stopIndex={tourStop}
          onNext={() =>
            tourStop === TOUR_STOPS.length - 1 ? endTour() : goToTourStop(tourStop + 1)
          }
          onSkip={endTour}
        />
      )}

      <WantToScoopNotice notice={wantToScoop.notice} onClose={wantToScoop.closeNotice} />

      <Analytics />
    </div>
    </WantToScoopProvider>
    </ModerationProvider>
  )
}