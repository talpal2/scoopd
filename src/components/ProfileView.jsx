import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllRows } from '../lib/fetchAll'
import { loadFollowLists } from '../lib/followLists'
import { describeExtras, getExtras } from '../lib/extras'
import {
  readOpenedProfile,
  readSavedCopy,
  rememberOpenedProfile,
  writeSavedCopy,
} from '../lib/savedCopy'
import {
  getCheckInFlavorEntries,
  getAverageRating,
  getCheckInStyles,
  getFlavorSummary,
  getOverallRating,
  getStyleLabel,
  isComboCheckIn,
  splitComboName,
} from '../lib/flavorBreakdown'
import { computeCheckInBadgeMap } from '../lib/badgeAttribution'
import { compareNewestFirst } from '../lib/scoopDate'
import { evaluateBadges, getBadgeUnlockKey } from '../lib/badges'
import { isCheckInAtHome } from '../lib/checkInPlace'
import { removeUnusedPhoto } from '../lib/imageUtils'
import BadgesSection from './BadgesSection'
import EditCheckInModal from './EditCheckInModal'
import FavoriteScoopsModal from './FavoriteScoopsModal'
import FollowingListModal from './FollowingListModal'
import PastScoopCard from './PastScoopCard'
import PastScoopSocialRow from './PastScoopSocialRow'
import ProfileHeaderCard from './ProfileHeaderCard'
import ScoopReactionsModal from './ScoopReactionsModal'
import ScoopStack from './ScoopStack'
import ScoopsWorldMapModal from './ScoopsWorldMapModal'
import SearchableFilterSelect from './SearchableFilterSelect'
import WantToScoopList from './WantToScoopList'
import {
  ArrowLeft,
  ChevronRight,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'

// How many Past Scoops cards to draw at a time. More are added as you scroll.
const PAST_SCOOPS_STEP = 30

// Reactions and comments load after the scoops, so carry over the ones already known
function keepSocial(rows, knownRows) {
  const known = new Map(knownRows.map((row) => [row.id, row]))
  return rows.map((row) => ({
    ...row,
    reactions: known.get(row.id)?.reactions,
    comments: known.get(row.id)?.comments,
  }))
}

const RATING_BUCKETS = Array.from({ length: 11 }, (_, idx) => (idx * 0.5).toFixed(1))

function buildScoopStackEntries(checkIns) {
  const entries = []
  for (const item of checkIns) {
    const flavorEntries = getCheckInFlavorEntries(item)
    const isIndividual =
      item?.flavor_breakdown?.mode === 'individual' && flavorEntries.length > 1

    if (isIndividual) {
      flavorEntries.forEach((f, idx) => {
        entries.push({
          stackId: `${item.id}-${f.id || idx}`,
          checkIn: item,
          flavorName: f.name,
          baseStyle: f.baseStyle || item.flavors?.base_style || '',
          rating: Number(f.rating ?? item.rating ?? 0),
          isCombo: false,
        })
      })
    } else {
      entries.push({
        stackId: `${item.id}-single`,
        checkIn: item,
        flavorName: item.flavors?.name || flavorEntries[0]?.name || 'Scoop',
        baseStyle: getStyleLabel(item),
        rating: Number(item.rating ?? 0),
        isCombo: isComboCheckIn(item),
      })
    }
  }
  return entries
}

function getTopValue(items, keyFn) {
  const counts = {}
  for (const item of items) {
    const val = keyFn(item)
    if (!val) continue
    counts[val] = (counts[val] || 0) + 1
  }
  const entries = Object.entries(counts)
  if (entries.length === 0) return null
  entries.sort((a, b) => b[1] - a[1])
  return { label: entries[0][0], count: entries[0][1] }
}

export default function ProfileView({
  userId,
  currentUserId,
  profile,
  checkIns,
  ownCheckIns,
  reactionsGivenCount: propReactionsGivenCount,
  commentsGivenCount: propCommentsGivenCount,
  birthday = null,
  onRefreshBadgeContext,
  followingIds = [],
  onFollowChange,
  onSelectUser,
  onBack,
  backLabel = 'Back to Feed',
  onProfileUpdated,
  onRefreshFeed,
  seenBadgeKeys = [],
  onMarkBadgesSeen,
  badgesToShow = null,
  onBadgesShown,
  onOpenCheckIn,
  refreshKey = 0,
  startEditing = false,
  onEditingClosed,
  onShowTour,
  onLogWant,
  onOpenWantedShop,
}) {
  const isOwnProfile = !currentUserId || userId === currentUserId

  // What this profile showed last time, to look at while the newest loads.
  // `App.jsx` gives each member their own ProfileView, so this never shows someone else.
  const [lastSeen] = useState(() => readOpenedProfile(userId))

  const [viewedProfile, setViewedProfile] = useState(
    () =>
      profile ||
      lastSeen?.profile ||
      // The Friends list already has their name and picture
      readSavedCopy(currentUserId, 'people')?.find((person) => person.id === userId) ||
      null
  )
  const [loadingProfile, setLoadingProfile] = useState(!viewedProfile)
  // Loaded with the profile, so Following and Followers open with the people already there.
  // Null until known, so a number never shows as 0 and then jumps.
  const [followLists, setFollowLists] = useState(
    () => lastSeen?.followLists || (isOwnProfile && readSavedCopy(userId, 'follow_lists')) || null
  )
  const [followListsError, setFollowListsError] = useState('')
  const [followModalMode, setFollowModalMode] = useState(null) // null | 'following' | 'followers'
  const [reactionsTarget, setReactionsTarget] = useState(null)
  const [localReactionsGivenCount, setLocalReactionsGivenCount] = useState(
    lastSeen?.reactionsGivenCount ?? 0
  )
  const [localCommentsGivenCount, setLocalCommentsGivenCount] = useState(
    lastSeen?.commentsGivenCount ?? 0
  )
  const [badgeRefreshVersion, setBadgeRefreshVersion] = useState(0)

  const [profileTab, setProfileTab] = useState('overview')
  const [newBadgeKeys, setNewBadgeKeys] = useState([]) // Marked "New" until you leave
  const badgesRef = useRef(null)
  const [selectedStackBucket, setSelectedStackBucket] = useState(null)
  // The favorite whose scoops are showing: { label, name, by: 'vessel' | 'style' }
  const [openFavorite, setOpenFavorite] = useState(null)
  const closeFavorite = useCallback(() => setOpenFavorite(null), [])
  const [showWorldMapModal, setShowWorldMapModal] = useState(false)
  const [sortBy, setSortBy] = useState('recent')
  const [searchQuery, setSearchQuery] = useState('')
  const [minRating, setMinRating] = useState('all')
  const [makerFilter, setMakerFilter] = useState('all')
  const [vesselFilter, setVesselFilter] = useState('all')
  const [styleFilter, setStyleFilter] = useState('all')
  const [noteFilter, setNoteFilter] = useState('all')
  const [comboOnly, setComboOnly] = useState(false)
  const [onlyWithPhotos, setOnlyWithPhotos] = useState(false)
  const [showFilters, setShowFilters] = useState(false)

  const [userCheckIns, setUserCheckIns] = useState(() =>
    isOwnProfile && ownCheckIns?.length > 0
      ? keepSocial(ownCheckIns, lastSeen?.checkIns || [])
      : lastSeen?.checkIns || []
  )
  const [scoopsLoaded, setScoopsLoaded] = useState(userCheckIns.length > 0)
  const [loadingScoops, setLoadingScoops] = useState(true)
  const [shownScoops, setShownScoops] = useState(PAST_SCOOPS_STEP)
  const [editingScoop, setEditingScoop] = useState(null)
  const [deletingId, setDeletingId] = useState(null)

  const loadSeqRef = useRef(0)
  const followSeqRef = useRef(0)
  const followListsLoadingRef = useRef(false)
  const socialSeqRef = useRef(0)
  const profileSeqRef = useRef(0)
  const ownCheckInsRef = useRef(ownCheckIns)
  const followingCountRef = useRef(followingIds.length)
  const onBadgesShownRef = useRef(onBadgesShown)

  useEffect(() => {
    onBadgesShownRef.current = onBadgesShown
  }, [onBadgesShown])

  useEffect(() => {
    followingCountRef.current = followingIds.length
  }, [followingIds.length])

  useEffect(() => {
    if (!scoopsLoaded || !viewedProfile) return
    rememberOpenedProfile(userId, {
      profile: viewedProfile,
      checkIns: userCheckIns,
      followLists,
      reactionsGivenCount: localReactionsGivenCount,
      commentsGivenCount: localCommentsGivenCount,
    })
  }, [
    userId,
    scoopsLoaded,
    viewedProfile,
    userCheckIns,
    followLists,
    localReactionsGivenCount,
    localCommentsGivenCount,
  ])

  const loadFollows = useCallback(async () => {
    if (!userId) return
    const seq = ++followSeqRef.current
    followListsLoadingRef.current = true
    setFollowListsError('')
    try {
      const lists = await loadFollowLists(userId)
      if (seq !== followSeqRef.current) return
      setFollowLists(lists)
      if (isOwnProfile) writeSavedCopy(userId, 'follow_lists', lists)
    } catch (err) {
      // Keep what is showing on transient errors
      if (seq === followSeqRef.current) {
        setFollowListsError(err?.message || 'Could not load this list.')
      }
    } finally {
      if (seq === followSeqRef.current) followListsLoadingRef.current = false
    }
  }, [userId, isOwnProfile])

  // Shows the people already known at once, and checks for changes behind them
  function openFollowList(mode) {
    setFollowModalMode(mode)
    if (!followListsLoadingRef.current) void loadFollows()
  }

  useEffect(() => {
    void loadFollows()
  }, [loadFollows])

  const loadViewedProfile = useCallback(async () => {
    if (profile && isOwnProfile) {
      setViewedProfile(profile)
      setLoadingProfile(false)
      return
    }
    if (!userId) return

    const seq = ++profileSeqRef.current
    setLoadingProfile(true)
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle()

      if (seq !== profileSeqRef.current) return
      // No answer for someone else means they can't be seen any more
      if (!error && (data || !isOwnProfile)) {
        setViewedProfile(data)
      }
    } finally {
      if (seq === profileSeqRef.current) {
        setLoadingProfile(false)
      }
    }
  }, [userId, profile, isOwnProfile])

  useEffect(() => {
    void loadViewedProfile()
  }, [loadViewedProfile])

  const loadSocialCounts = useCallback(async () => {
    if (!userId) return
    const seq = ++socialSeqRef.current
    try {
      const [reactionsRes, commentsRes] = await Promise.all([
        supabase
          .from('reactions')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId),
        supabase
          .from('comments')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', userId),
      ])

      if (seq !== socialSeqRef.current) return

      if (typeof reactionsRes.count === 'number') {
        setLocalReactionsGivenCount(reactionsRes.count)
      }
      if (typeof commentsRes.count === 'number') {
        setLocalCommentsGivenCount(commentsRes.count)
      }
      setBadgeRefreshVersion((v) => v + 1)
    } catch {
      // Keep existing counts on transient errors
    }
  }, [userId])

  useEffect(() => {
    void loadSocialCounts()
  }, [loadSocialCounts])

  const loadAllUserCheckIns = useCallback(async () => {
    if (!userId) return
    const seq = ++loadSeqRef.current
    setLoadingScoops(true)

    // Asked for at the same time as the scoops, so there's one wait instead of three
    const socialRequest = Promise.all([
      fetchAllRows(() =>
        supabase
          .from('reactions')
          .select('id, checkin_id, user_id, check_ins!inner()')
          .eq('check_ins.user_id', userId)
          .order('id')
      ),
      fetchAllRows(() =>
        supabase
          .from('comments')
          .select(
            'id, checkin_id, user_id, body, created_at, check_ins!inner(), profiles (id, username, display_name), comment_tags (tagged_user_id, username), comment_reactions (user_id)'
          )
          .eq('check_ins.user_id', userId)
          .order('created_at', { ascending: true })
          .order('id')
      ),
    ])
    // If the scoops fail first, nothing is left waiting for this
    socialRequest.catch(() => {})

    try {
      let baseRows = null
      const latestOwn = ownCheckInsRef.current
      if (isOwnProfile && Array.isArray(latestOwn) && latestOwn.length > 0) {
        baseRows = latestOwn
      } else {
        const { data, error } = await fetchAllRows(() =>
          supabase
            .from('check_ins')
            .select(`
              *,
              check_in_tags (tagged_user_id),
              check_in_mentions (tagged_user_id, username),
              flavors (
                name,
                base_style,
                makers (id, parent_maker_id, name, address, type, city, country, lat, lng)
              )
            `)
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .order('id')
        )

        if (!error && Array.isArray(data)) {
          baseRows = data
        }
      }

      if (seq !== loadSeqRef.current) return

      if (Array.isArray(baseRows)) {
        setScoopsLoaded(true)
        if (baseRows.length === 0) {
          setUserCheckIns([])
          setBadgeRefreshVersion((v) => v + 1)
          return
        }

        setUserCheckIns((prev) => keepSocial(baseRows, prev))

        const [reactionsRes, commentsRes] = await socialRequest
        if (seq !== loadSeqRef.current) return
        // Keep what is showing if these couldn't load, rather than showing none
        if (reactionsRes.error || commentsRes.error) return

        const reactionsByCheckIn = new Map()
        for (const r of reactionsRes.data) {
          const list = reactionsByCheckIn.get(r.checkin_id) || []
          list.push(r)
          reactionsByCheckIn.set(r.checkin_id, list)
        }

        const commentsByCheckIn = new Map()
        for (const c of commentsRes.data) {
          const list = commentsByCheckIn.get(c.checkin_id) || []
          list.push(c)
          commentsByCheckIn.set(c.checkin_id, list)
        }

        const enriched = baseRows.map((row) => ({
          ...row,
          reactions: reactionsByCheckIn.get(row.id) || [],
          comments: commentsByCheckIn.get(row.id) || [],
        }))

        setUserCheckIns(enriched)
        setBadgeRefreshVersion((v) => v + 1)
      }
    } catch {
      // Leave previously loaded check-ins intact on transient errors
    } finally {
      if (seq === loadSeqRef.current) {
        setLoadingScoops(false)
      }
    }
  }, [userId, isOwnProfile])

  useEffect(() => {
    void loadAllUserCheckIns()
  }, [loadAllUserCheckIns])

  // Show changes made elsewhere, such as in the pop-out, once the app has reloaded your scoops
  useEffect(() => {
    if (ownCheckInsRef.current === ownCheckIns) return
    ownCheckInsRef.current = ownCheckIns
    if (Array.isArray(ownCheckIns)) void loadAllUserCheckIns()
  }, [ownCheckIns, loadAllUserCheckIns])

  useEffect(() => {
    if (!refreshKey) return
    void loadViewedProfile()
    void loadFollows()
    void loadSocialCounts()
    void loadAllUserCheckIns()
  }, [refreshKey, loadViewedProfile, loadFollows, loadSocialCounts, loadAllUserCheckIns])


  // Preserve prop reference compatibility without triggering hydration loops
  useEffect(() => {
    if (!checkIns) return
  }, [checkIns])

  const shownFollowingCount = isOwnProfile
    ? followingCountRef.current
    : followLists?.following.length ?? null
  const effectiveFollowingCount = shownFollowingCount ?? 0
  const effectiveReactionsGivenCount =
    isOwnProfile && typeof propReactionsGivenCount === 'number'
      ? propReactionsGivenCount
      : localReactionsGivenCount
  const effectiveCommentsGivenCount =
    isOwnProfile && typeof propCommentsGivenCount === 'number'
      ? propCommentsGivenCount
      : localCommentsGivenCount

  const evaluatedBadges = useMemo(() => {
    void badgeRefreshVersion
    return evaluateBadges({
      checkIns: userCheckIns,
      followingCount: effectiveFollowingCount,
      reactionsGivenCount: effectiveReactionsGivenCount,
      commentsGivenCount: effectiveCommentsGivenCount,
      birthday,
    })
  }, [
    userCheckIns,
    effectiveFollowingCount,
    effectiveReactionsGivenCount,
    effectiveCommentsGivenCount,
    birthday,
    badgeRefreshVersion,
  ])

  const seenBadgeSet = useMemo(
    () => new Set(Array.isArray(seenBadgeKeys) ? seenBadgeKeys : []),
    [seenBadgeKeys]
  )

  const unseenBadgeKeys = useMemo(
    () =>
      evaluatedBadges
        .filter((b) => b.unlocked && !seenBadgeSet.has(getBadgeUnlockKey(b)))
        .map((b) => getBadgeUnlockKey(b)),
    [evaluatedBadges, seenBadgeSet]
  )

  // Adds more cards a screen or two before you reach the end of the list
  const moreScoopsRef = useCallback((marker) => {
    if (!marker) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShownScoops((count) => count + PAST_SCOOPS_STEP)
        }
      },
      { rootMargin: '1200px' }
    )
    observer.observe(marker)
    return () => observer.disconnect()
  }, [])

  // From the new badge pop-up or the bell: go to Award Badges once the profile is showing
  useEffect(() => {
    if (!badgesToShow || loadingProfile || !scoopsLoaded) return undefined
    setProfileTab('overview')
    // A moment later, because opening the profile starts it at the top
    const timer = window.setTimeout(() => {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      badgesRef.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' })
      setNewBadgeKeys(badgesToShow.newKeys)
      onBadgesShownRef.current?.()
    }, 150)
    return () => window.clearTimeout(timer)
  }, [badgesToShow, loadingProfile, scoopsLoaded])

  function handleOpenScoop(item) {
    // The app already knows the badges on your own scoops
    const badges = isOwnProfile
      ? undefined
      : computeCheckInBadgeMap(userCheckIns).get(item.id) || []
    // Everything on the card is already here, so the pop-out can open without waiting
    onOpenCheckIn?.(item.id, badges, { ...item, profiles: viewedProfile, check_in_tags: [] })
  }

  async function handleDeleteScoop(scoopId) {
    if (!isOwnProfile) return

    setDeletingId(scoopId)
    try {
      const { error } = await supabase
        .from('check_ins')
        .delete()
        .eq('id', scoopId)
        .eq('user_id', currentUserId)

      if (error) {
        alert(`Could not delete scoop: ${error.message}`)
        return
      }

      void removeUnusedPhoto(userCheckIns.find((item) => item.id === scoopId)?.photo_url)
      setUserCheckIns((prev) => prev.filter((item) => item.id !== scoopId))
      setBadgeRefreshVersion((v) => v + 1)
      if (typeof onRefreshBadgeContext === 'function') {
        onRefreshBadgeContext()
      }
      if (onRefreshFeed) {
        onRefreshFeed()
      }
    } finally {
      setDeletingId(null)
    }
  }

  const availableMakers = Array.from(
    new Set(userCheckIns.map((c) => c.flavors?.makers?.name).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b))

  const availableVessels = Array.from(
    new Set(userCheckIns.map((c) => c.vessel).filter(Boolean))
  ).sort()

  const availableStyles = Array.from(
    new Set(userCheckIns.flatMap(getCheckInStyles))
  ).sort()

  const availableNotes = Array.from(
    new Set(
      userCheckIns.flatMap((c) =>
        Array.isArray(c.tasting_notes) ? c.tasting_notes : []
      )
    )
  ).sort()

  const activeFilterCount = [
    searchQuery.trim() !== '',
    minRating !== 'all',
    makerFilter !== 'all',
    vesselFilter !== 'all',
    styleFilter !== 'all',
    noteFilter !== 'all',
    comboOnly,
    onlyWithPhotos,
  ].filter(Boolean).length

  function resetFilters() {
    setSearchQuery('')
    setMinRating('all')
    setMakerFilter('all')
    setVesselFilter('all')
    setStyleFilter('all')
    setNoteFilter('all')
    setComboOnly(false)
    setOnlyWithPhotos(false)
  }

  const filteredCheckIns = userCheckIns.filter((item) => {
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase()
      const breakdownNames = getCheckInFlavorEntries(item).map((e) => e.name)
      const haystack = [
        item.flavors?.name,
        ...breakdownNames,
        describeExtras(getExtras(item)),
        item.flavors?.makers?.name,
        item.flavors?.makers?.address,
        item.flavors?.makers?.city,
        item.flavors?.makers?.country,
        item.comment,
        ...(Array.isArray(item.tasting_notes) ? item.tasting_notes : []),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(q)) return false
    }

    if (minRating !== 'all' && getOverallRating(item) < Number(minRating)) {
      return false
    }

    if (makerFilter !== 'all' && item.flavors?.makers?.name !== makerFilter) {
      return false
    }

    if (vesselFilter !== 'all' && item.vessel !== vesselFilter) {
      return false
    }

    if (styleFilter !== 'all' && !getCheckInStyles(item).includes(styleFilter)) {
      return false
    }

    if (
      noteFilter !== 'all' &&
      (!Array.isArray(item.tasting_notes) || !item.tasting_notes.includes(noteFilter))
    ) {
      return false
    }

    if (comboOnly && !isComboCheckIn(item)) {
      return false
    }

    if (onlyWithPhotos && !item.photo_url) {
      return false
    }

    return true
  })

  const sortedCheckIns = [...filteredCheckIns].sort((a, b) => {
    if (sortBy === 'highest') {
      return getOverallRating(b) - getOverallRating(a)
    }
    if (sortBy === 'lowest') {
      return getOverallRating(a) - getOverallRating(b)
    }
    return compareNewestFirst(a, b)
  })

  const stackEntries = buildScoopStackEntries(userCheckIns)

  const stackBucketScoops = selectedStackBucket
    ? stackEntries
        .filter((entry) => entry.rating.toFixed(1) === selectedStackBucket)
        .sort((a, b) => compareNewestFirst(a.checkIn, b.checkIn))
    : []

  const avgRating = getAverageRating(userCheckIns)?.toFixed(2) ?? '—'

  const topVessel = getTopValue(userCheckIns, (c) => c.vessel)
  const favoriteConeType = getTopValue(
    userCheckIns.filter((c) => (c.vessel || '').toLowerCase().includes('cone')),
    (c) => c.vessel
  )
  const topStyle = getTopValue(userCheckIns.flatMap(getCheckInStyles), (style) => style)

  const favoriteScoops = openFavorite
    ? userCheckIns
        .filter((c) =>
          openFavorite.by === 'style'
            ? getCheckInStyles(c).includes(openFavorite.name)
            : c.vessel === openFavorite.name
        )
        .sort(compareNewestFirst)
    : []

  const countries = new Set(
    userCheckIns
      .filter((c) => !isCheckInAtHome(c))
      .map((c) => (c.flavors?.makers?.country || '').trim())
      .filter(Boolean)
  )
  const countriesList = Array.from(countries).sort((a, b) => a.localeCompare(b))

  const ratingCounts = Object.fromEntries(RATING_BUCKETS.map((b) => [b, 0]))
  for (const entry of stackEntries) {
    const key = entry.rating.toFixed(1)
    if (Object.prototype.hasOwnProperty.call(ratingCounts, key)) {
      ratingCounts[key] += 1
    }
  }

  const listIsPublic = Boolean(viewedProfile?.want_to_scoop_public)
  // If they make it private while it's open, go back to the overview
  const shownTab =
    profileTab === 'wants' && !isOwnProfile && !listIsPublic ? 'overview' : profileTab

  const activeName =
    viewedProfile?.display_name ||
    (viewedProfile?.username ? `@${viewedProfile.username}` : 'Scooper')
  const firstPossessive = isOwnProfile
    ? 'Your'
    : `${viewedProfile?.display_name || viewedProfile?.username || 'Their'}'s`
  if (loadingProfile && !viewedProfile) {
    return (
      <div className="rounded-[20px] bg-white p-6 text-center text-sm text-muted shadow-xs">
        Loading scooper profile...
      </div>
    )
  }

  const backButton = !isOwnProfile && onBack && (
    <div className="flex items-center justify-between">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-full py-1.5 pr-3 text-sm font-semibold text-ink hover:underline"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        <span>{backLabel}</span>
      </button>
    </div>
  )

  // One of you blocked the other, or the account was deleted. It doesn't say which.
  if (!isOwnProfile && !viewedProfile) {
    return (
      <div className="space-y-3">
        {backButton}
        <p className="rounded-[20px] bg-white p-6 text-center text-sm text-muted shadow-xs">
          This profile isn&apos;t available.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {backButton}

      {/* Profile Sub-Navigation Tabs */}
      <div className="flex gap-6 border-b border-line px-1">
        {[
          { id: 'overview', label: 'Overview' },
          { id: 'history', label: 'Past Scoops', tour: 'past-scoops-tab' },
          // Someone else's shows only when they made it public
          ...(isOwnProfile || listIsPublic ? [{ id: 'wants', label: 'Want to Scoop', tour: 'want-to-scoop-tab' }] : []),
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-tour={tab.tour}
            aria-pressed={shownTab === tab.id}
            onClick={() => setProfileTab(tab.id)}
            className={`-mb-px border-b-2 py-2.5 text-[15px] transition ${
              shownTab === tab.id
                ? 'border-pink-600 font-semibold text-ink'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {shownTab === 'wants' ? (
        <WantToScoopList
          userId={userId}
          isOwn={isOwnProfile}
          isPublic={listIsPublic}
          refreshKey={refreshKey}
          onPublicChanged={onProfileUpdated}
          onLog={onLogWant}
          onOpenShop={onOpenWantedShop}
        />
      ) : shownTab === 'overview' ? (
        <div className="screen-in space-y-3">
          <ProfileHeaderCard
            userId={userId}
            currentUserId={currentUserId}
            profile={viewedProfile}
            isOwnProfile={isOwnProfile}
            birthday={birthday}
            followingIds={followingIds}
            onFollowChange={() => {
              void loadFollows()
              setBadgeRefreshVersion((v) => v + 1)
              if (onFollowChange) onFollowChange()
            }}
            onProfileUpdated={(details) => {
              void loadViewedProfile()
              if (onProfileUpdated) onProfileUpdated(details)
            }}
            startEditing={startEditing}
            onEditingClosed={onEditingClosed}
          >
            <div className="grid grid-cols-4 text-center">
              {[
                { label: 'Scoops', value: scoopsLoaded ? userCheckIns.length : null, onOpen: () => setProfileTab('history') },
                { label: 'Average', value: avgRating },
                {
                  label: 'Following',
                  value: shownFollowingCount,
                  onOpen: () => openFollowList('following'),
                },
                {
                  label: 'Followers',
                  value: followLists?.followers.length ?? null,
                  onOpen: () => openFollowList('followers'),
                },
              ].map(({ label, value, onOpen }) => {
                const Tag = onOpen ? 'button' : 'div'
                return (
                  <Tag
                    key={label}
                    type={onOpen ? 'button' : undefined}
                    onClick={onOpen}
                    className={`rounded-xl py-1 ${onOpen ? 'transition hover:bg-cream' : ''}`}
                  >
                    <span className="block text-[19px] font-bold tabular-nums text-ink">
                      {typeof value === 'number' ? value.toLocaleString('en-US') : value ?? '–'}
                    </span>
                    <span className="block text-xs text-muted">{label}</span>
                  </Tag>
                )
              })}
            </div>
          </ProfileHeaderCard>

          {/* Scoop'd Stack */}
          <section className="space-y-4 rounded-[20px] bg-white p-4 shadow-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-[17px] font-bold text-ink">
                  {firstPossessive} Scoop&apos;d Stack
                </h3>
                <p className="text-[13px] text-muted">
                  Tap any scoop to see the ice creams with that rating
                </p>
              </div>
              <span className="mt-1 text-[13px] text-muted whitespace-nowrap">
                {stackEntries.length.toLocaleString('en-US')}{' '}
                {stackEntries.length === 1 ? 'scoop' : 'scoops'}
              </span>
            </div>

            {loadingScoops && userCheckIns.length === 0 ? (
              <p className="text-sm text-muted">Loading scoops...</p>
            ) : (
              <>
                {stackEntries.length === 0 && (
                  <p className="text-sm text-muted">
                    {isOwnProfile
                      ? 'Log a scoop to start stacking your cone tower.'
                      : 'No scoops logged yet.'}
                  </p>
                )}
                <ScoopStack
                  ratings={RATING_BUCKETS}
                  counts={ratingCounts}
                  selected={selectedStackBucket}
                  onSelect={(bucket) =>
                    setSelectedStackBucket((prev) => (prev === bucket ? null : bucket))
                  }
                />
              </>
            )}

            {/* Selected Rating Tier Drill-Down List */}
            {selectedStackBucket && (
              <div className="space-y-2.5 border-t border-line pt-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-[15px] font-bold text-ink">
                      {selectedStackBucket} Rated Ice Creams ({stackBucketScoops.length})
                    </h4>
                    <p className="text-[13px] text-muted">
                      Every scoop rated {selectedStackBucket} / 5.0
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedStackBucket(null)}
                    className="inline-flex items-center gap-1 rounded-full bg-cream px-3 py-1.5 text-[13px] font-semibold text-ink hover:bg-line"
                  >
                    <X className="h-3.5 w-3.5" /> Close
                  </button>
                </div>

                {stackBucketScoops.length === 0 ? (
                  <p className="text-sm text-muted py-3 text-center">
                    No ice creams rated {selectedStackBucket} yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {stackBucketScoops.map((entry) => {
                      const { checkIn: item, flavorName, baseStyle, rating, isCombo } = entry

                      return (
                        <PastScoopCard
                          key={entry.stackId}
                          item={item}
                          inset
                          flavors={(isCombo ? splitComboName(flavorName) : [flavorName]).map(
                            (name) => ({ name, rating })
                          )}
                          rating={rating}
                          baseStyle={baseStyle}
                          isCombo={isCombo}
                          canManage={isOwnProfile}
                          deleting={deletingId === item.id}
                          onOpen={() => handleOpenScoop(item)}
                          onSelectUser={onSelectUser}
                          onEdit={() => setEditingScoop(item)}
                          onDelete={() => handleDeleteScoop(item.id)}
                        />
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Favorites */}
          <section className="divide-y divide-line rounded-[20px] bg-white px-4 text-[15px] shadow-xs">
            {[
              { label: 'Most common vessel', top: topVessel, by: 'vessel', showCount: true },
              { label: 'Favorite cone', top: favoriteConeType, by: 'vessel', showCount: true },
              { label: 'Go-to style', top: topStyle, by: 'style' },
            ].map(({ label, top, by, showCount }) =>
              top ? (
                <button
                  key={label}
                  type="button"
                  onClick={() => setOpenFavorite({ label, name: top.label, by })}
                  className="flex w-full items-center justify-between gap-4 py-3.5 text-left"
                >
                  <span className="text-muted">{label}</span>
                  <span className="flex items-center gap-1 text-right font-semibold text-ink">
                    {showCount ? `${top.label} (${top.count})` : top.label}
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                  </span>
                </button>
              ) : (
                <div key={label} className="flex items-center justify-between gap-4 py-3.5">
                  <span className="text-muted">{label}</span>
                  <span className="font-semibold text-ink">—</span>
                </div>
              )
            )}
            <button
              type="button"
              onClick={() => setShowWorldMapModal(true)}
              className="flex w-full items-center justify-between gap-4 py-3.5 text-left"
            >
              <span className="text-muted">World scoop map</span>
              <span className="flex items-center gap-1 font-semibold text-ink">
                {countries.size} {countries.size === 1 ? 'country' : 'countries'}
                <ChevronRight className="h-4 w-4 text-muted" />
              </span>
            </button>
          </section>

          {/* Award Badges */}
          <div ref={badgesRef} className="scroll-mt-[calc(4.5rem+env(safe-area-inset-top))]">
            <BadgesSection
              userId={userId}
              newBadgeKeys={newBadgeKeys}
              checkIns={userCheckIns}
              followingCount={effectiveFollowingCount}
              reactionsGivenCount={effectiveReactionsGivenCount}
              commentsGivenCount={effectiveCommentsGivenCount}
              birthday={birthday}
              refreshVersion={badgeRefreshVersion}
              showGoals={isOwnProfile && scoopsLoaded}
              unseenBadgeKeys={isOwnProfile ? unseenBadgeKeys : []}
              onMarkBadgesSeen={isOwnProfile ? onMarkBadgesSeen : undefined}
            />
          </div>

          {isOwnProfile && onShowTour && (
            <div className="text-center">
              <button type="button" onClick={onShowTour} className="btn-text px-3 py-2">
                Show Tour
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Past Scoops Tab with Filtering */
        <section className="screen-in space-y-3">
          <div className="flex gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted" />
              <input
                type="text"
                aria-label="Search scoops"
                placeholder={isOwnProfile ? 'Search your scoops' : 'Search scoops'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-11 w-full rounded-full bg-white pl-11 pr-10 text-base text-ink shadow-xs placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-pink-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-muted hover:text-ink"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              aria-label="Filters"
              aria-expanded={showFilters}
              onClick={() => setShowFilters(!showFilters)}
              className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full shadow-xs transition ${
                showFilters || activeFilterCount > 0
                  ? 'bg-pink-100 text-pink-800'
                  : 'bg-white text-ink hover:bg-blush'
              }`}
            >
              <SlidersHorizontal className="h-[18px] w-[18px]" />
              {activeFilterCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-pink-600 px-1 text-[11px] font-bold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-5 px-1 text-sm">
            {[
              { id: 'recent', label: 'Recent' },
              { id: 'highest', label: 'Top rated' },
              { id: 'lowest', label: 'Lowest' },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={sortBy === option.id}
                onClick={() => setSortBy(option.id)}
                className={`py-1 transition ${
                  sortBy === option.id ? 'font-semibold text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                {option.label}
              </button>
            ))}
            <span className="ml-auto text-[13px] tabular-nums text-muted">
              {sortedCheckIns.length === userCheckIns.length
                ? `${userCheckIns.length.toLocaleString('en-US')} ${
                    userCheckIns.length === 1 ? 'scoop' : 'scoops'
                  }`
                : `${sortedCheckIns.length.toLocaleString('en-US')} of ${userCheckIns.length.toLocaleString('en-US')}`}
            </span>
          </div>

          {/* Collapsible Multi-Filter Drawer */}
          {showFilters && (
            <div className="space-y-3 rounded-[20px] bg-white p-4 shadow-xs">
              <div>
                <p className="mb-1.5 text-[13px] font-semibold text-ink">
                  Minimum Rating
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'All', val: 'all' },
                    { label: '3.0+', val: '3.0' },
                    { label: '4.0+', val: '4.0' },
                    { label: '4.5+', val: '4.5' },
                    { label: '5.0 Only', val: '5.0' },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => setMinRating(opt.val)}
                      className={`rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${
                        minRating === opt.val
                          ? 'bg-pink-600 text-white'
                          : 'bg-cream text-ink hover:bg-line'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <SearchableFilterSelect
                  label="Shop or brand"
                  allLabel="All Shops & Brands"
                  options={availableMakers}
                  value={makerFilter}
                  onChange={setMakerFilter}
                />

                <SearchableFilterSelect
                  label="Vessel"
                  allLabel="All Vessels"
                  options={availableVessels}
                  value={vesselFilter}
                  onChange={setVesselFilter}
                />

                <SearchableFilterSelect
                  label="Base Style"
                  allLabel="All Styles"
                  options={availableStyles}
                  value={styleFilter}
                  onChange={setStyleFilter}
                />

                <SearchableFilterSelect
                  label="Tasting Note"
                  allLabel="All Notes"
                  options={availableNotes}
                  value={noteFilter}
                  onChange={setNoteFilter}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={comboOnly}
                      onChange={(e) => setComboOnly(e.target.checked)}
                      className="rounded border-gray-300 text-pink-500 focus:ring-pink-400"
                    />
                    <span>Combo scoops only</span>
                  </label>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyWithPhotos}
                      onChange={(e) => setOnlyWithPhotos(e.target.checked)}
                      className="rounded border-gray-300 text-pink-500 focus:ring-pink-400"
                    />
                    <span>Only scoops with photos</span>
                  </label>
                </div>

                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-[11px] font-bold text-pink-600 hover:text-pink-700 underline"
                  >
                    Reset all filters
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Filtered Results List */}
          {loadingScoops && userCheckIns.length === 0 ? (
            <p className="text-sm text-muted py-4 text-center">
              Loading past scoops...
            </p>
          ) : userCheckIns.length === 0 ? (
            <p className="text-sm text-muted py-4 text-center">
              {isOwnProfile
                ? "You haven't logged any scoops yet."
                : 'No scoops logged yet.'}
            </p>
          ) : sortedCheckIns.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-sm text-muted">No scoops match your current filters.</p>
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-full bg-pink-600 text-white text-sm font-semibold hover:bg-pink-700"
              >
                Clear Filters
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {sortedCheckIns.slice(0, shownScoops).map((item) => {
                const { flavors, ratedSeparately, isCombo, rating, title } = getFlavorSummary(item)

                return (
                  <PastScoopCard
                    key={item.id}
                    item={item}
                    flavors={flavors}
                    ratedSeparately={ratedSeparately}
                    rating={rating}
                    baseStyle={getStyleLabel(item)}
                    isCombo={isCombo}
                    canManage={isOwnProfile}
                    deleting={deletingId === item.id}
                    onOpen={() => handleOpenScoop(item)}
                    onSelectUser={onSelectUser}
                    onEdit={() => setEditingScoop(item)}
                    onDelete={() => handleDeleteScoop(item.id)}
                    renderActions={() => (
                      <PastScoopSocialRow
                        item={item}
                        summaryTitle={title}
                        currentUserId={currentUserId}
                        onSelectUser={onSelectUser}
                        onOpenReactions={(checkInId, scoopTitle) =>
                          setReactionsTarget({ checkInId, title: scoopTitle })
                        }
                        onMutated={() => {
                          void loadAllUserCheckIns()
                          void loadSocialCounts()
                          void loadFollows()
                          if (onRefreshFeed) {
                            onRefreshFeed()
                          }
                        }}
                      />
                    )}
                  />
                )
              })}
              {shownScoops < sortedCheckIns.length && (
                <div ref={moreScoopsRef} className="py-4 text-center text-sm text-muted">
                  Loading more scoops...
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {openFavorite && (
        <FavoriteScoopsModal
          title={openFavorite.name}
          label={openFavorite.label}
          scoops={favoriteScoops}
          canManage={isOwnProfile}
          deletingId={deletingId}
          onClose={closeFavorite}
          onOpen={handleOpenScoop}
          onSelectUser={(id) => {
            closeFavorite()
            onSelectUser?.(id)
          }}
          onEdit={setEditingScoop}
          onDelete={handleDeleteScoop}
        />
      )}

      {followModalMode && (
        <FollowingListModal
          people={followLists?.[followModalMode]}
          loadError={followListsError}
          targetLabel={activeName}
          mode={followModalMode}
          currentUserId={currentUserId}
          followingIds={followingIds}
          onFollowChange={() => {
            void loadFollows()
            if (onFollowChange) onFollowChange()
          }}
          onClose={() => setFollowModalMode(null)}
          onSelectUser={(selectedId) => {
            if (onSelectUser) {
              onSelectUser(selectedId)
            }
          }}
        />
      )}

      {reactionsTarget && (
        <ScoopReactionsModal
          checkInId={reactionsTarget.checkInId}
          scoopTitle={reactionsTarget.title}
          onClose={() => setReactionsTarget(null)}
          onSelectUser={(selectedId) => {
            if (onSelectUser) {
              onSelectUser(selectedId)
            }
          }}
        />
      )}

      {showWorldMapModal && (
        <ScoopsWorldMapModal
          title={`${firstPossessive} World Scoop Map`}
          scoops={userCheckIns}
          countriesList={countriesList}
          onClose={() => setShowWorldMapModal(false)}
        />
      )}

      {isOwnProfile && editingScoop && (
        <EditCheckInModal
          item={editingScoop}
          userId={currentUserId}
          onClose={() => setEditingScoop(null)}
          onSaved={() => {
            setEditingScoop(null)
            void loadAllUserCheckIns()
            void loadSocialCounts()
            if (typeof onRefreshBadgeContext === 'function') {
              onRefreshBadgeContext()
            }
            if (onRefreshFeed) {
              onRefreshFeed()
            }
          }}
        />
      )}
    </div>
  )
}
