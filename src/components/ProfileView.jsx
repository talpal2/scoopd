import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllByIds, fetchAllRows } from '../lib/fetchAll'
import { getCheckInFlavorEntries } from '../lib/flavorBreakdown'
import { evaluateBadges, getBadgeUnlockKey } from '../lib/badges'
import { formatStoreAddress, isCheckInAtHome } from './LogScoopModal'
import BadgesSection from './BadgesSection'
import EditCheckInModal from './EditCheckInModal'
import FollowingListModal from './FollowingListModal'
import PastScoopSocialRow from './PastScoopSocialRow'
import ProfileHeaderCard from './ProfileHeaderCard'
import ScoopReactionsModal from './ScoopReactionsModal'
import ScoopsWorldMapModal from './ScoopsWorldMapModal'
import SearchableFilterSelect from './SearchableFilterSelect'
import {
  ArrowLeft,
  MapPin,
  Pencil,
  Search,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react'

const RATING_BUCKETS = Array.from({ length: 11 }, (_, idx) => (idx * 0.5).toFixed(1))

const SCOOP_COLORS = [
  'bg-slate-200 text-slate-700 border-slate-300',
  'bg-stone-200 text-stone-700 border-slate-300',
  'bg-amber-100 text-amber-800 border-amber-200',
  'bg-amber-200 text-amber-900 border-amber-300',
  'bg-orange-100 text-orange-900 border-orange-200',
  'bg-orange-200 text-orange-950 border-orange-300',
  'bg-rose-100 text-rose-800 border-rose-200',
  'bg-rose-200 text-rose-900 border-rose-300',
  'bg-pink-200 text-pink-900 border-pink-300',
  'bg-pink-300 text-pink-950 border-pink-400',
  'bg-pink-500 text-white border-pink-600',
]

function formatCheckInRating(value) {
  const num = Number(value ?? 0)
  if (!Number.isFinite(num)) return '0.0'
  const roundedTwo = Math.round(num * 100) / 100
  return Math.abs(roundedTwo * 10 - Math.round(roundedTwo * 10)) < 0.001
    ? roundedTwo.toFixed(1)
    : roundedTwo.toFixed(2)
}

function isComboCheckIn(item) {
  if (item?.flavor_breakdown?.mode === 'combo') return true
  if (item?.flavor_breakdown?.mode === 'individual') return false
  return Boolean(item?.flavors?.name?.includes(' + '))
}

function getCheckInSummaryTitle(item) {
  const entries = getCheckInFlavorEntries(item)
  if (item?.flavor_breakdown?.mode === 'individual' && entries.length > 1) {
    return entries.map((e) => e.name).join(' + ')
  }
  return item?.flavors?.name || entries[0]?.name || 'Scoop'
}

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
        baseStyle: item.flavors?.base_style || flavorEntries[0]?.baseStyle || '',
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

function ScoopEntryHeader({ item }) {
  const flavorEntries = getCheckInFlavorEntries(item)
  const isIndividualBreakdown =
    item?.flavor_breakdown?.mode === 'individual' && flavorEntries.length > 1
  const isCombo = isComboCheckIn(item)
  const formattedAddress = formatStoreAddress(item)

  return (
    <div className="min-w-0">
      {isIndividualBreakdown ? (
        <div className="flex flex-wrap gap-1 mb-0.5">
          {flavorEntries.map((entry) => (
            <span
              key={entry.id}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-bold text-gray-800"
            >
              <span>{entry.name}</span>
              <span className="text-pink-600">{Number(entry.rating).toFixed(1)}★</span>
            </span>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-1.5 flex-wrap">
          <p className="text-xs font-extrabold text-gray-900 truncate">
            {item.flavors?.name || flavorEntries[0]?.name}
          </p>
          {isCombo && (
            <span className="px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-bold text-pink-700 shrink-0">
              Combo Scoop
            </span>
          )}
        </div>
      )}
      <p className="text-[11px] font-medium text-pink-600 truncate">
        {item.flavors?.makers?.name}
        {formattedAddress ? ` • ${formattedAddress}` : ''}
      </p>
    </div>
  )
}

export default function ProfileView({
  userId,
  currentUserId,
  profile,
  checkIns,
  ownCheckIns,
  reactionsGivenCount: propReactionsGivenCount,
  commentsGivenCount: propCommentsGivenCount,
  onRefreshBadgeContext,
  followingIds = [],
  onFollowChange,
  onSelectUser,
  onBack,
  onProfileUpdated,
  onRefreshFeed,
  seenBadgeKeys = [],
  onMarkBadgesSeen,
  refreshKey = 0,
}) {
  const isOwnProfile = !currentUserId || userId === currentUserId

  const [viewedProfile, setViewedProfile] = useState(profile || null)
  const [loadingProfile, setLoadingProfile] = useState(!profile)
  const [theirFollowingCount, setTheirFollowingCount] = useState(0)
  const [followersCount, setFollowersCount] = useState(0)
  const [followModalMode, setFollowModalMode] = useState(null) // null | 'following' | 'followers'
  const [reactionsTarget, setReactionsTarget] = useState(null)
  const [localReactionsGivenCount, setLocalReactionsGivenCount] = useState(0)
  const [localCommentsGivenCount, setLocalCommentsGivenCount] = useState(0)
  const [badgeRefreshVersion, setBadgeRefreshVersion] = useState(0)

  const [profileTab, setProfileTab] = useState('overview')
  const [selectedStackBucket, setSelectedStackBucket] = useState(null)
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

  const [userCheckIns, setUserCheckIns] = useState([])
  const [loadingScoops, setLoadingScoops] = useState(false)
  const [editingScoop, setEditingScoop] = useState(null)
  const [deletingId, setDeletingId] = useState(null)

  const loadSeqRef = useRef(0)
  const followSeqRef = useRef(0)
  const socialSeqRef = useRef(0)
  const profileSeqRef = useRef(0)
  const ownCheckInsRef = useRef(ownCheckIns)
  const followingCountRef = useRef(followingIds.length)

  useEffect(() => {
    ownCheckInsRef.current = ownCheckIns
  }, [ownCheckIns])

  useEffect(() => {
    followingCountRef.current = followingIds.length
  }, [followingIds.length])

  useEffect(() => {
    setSelectedStackBucket(null)
    setProfileTab('overview')
    setFollowModalMode(null)
    setReactionsTarget(null)
    setShowFilters(false)
    setSearchQuery('')
    setMinRating('all')
    setMakerFilter('all')
    setVesselFilter('all')
    setStyleFilter('all')
    setNoteFilter('all')
    setComboOnly(false)
    setOnlyWithPhotos(false)
  }, [userId])

  const loadFollowCounts = useCallback(async () => {
    if (!userId) return
    const seq = ++followSeqRef.current
    try {
      const [followingRes, followersRes] = await Promise.all([
        supabase
          .from('follows')
          .select('following_id', { count: 'exact', head: true })
          .eq('follower_id', userId),
        supabase
          .from('follows')
          .select('follower_id', { count: 'exact', head: true })
          .eq('following_id', userId),
      ])

      if (seq !== followSeqRef.current) return

      if (typeof followingRes.count === 'number') {
        setTheirFollowingCount(followingRes.count)
      }
      if (typeof followersRes.count === 'number') {
        setFollowersCount(followersRes.count)
      }
    } catch {
      // Keep existing counts on transient errors
    }
  }, [userId])

  useEffect(() => {
    void loadFollowCounts()
  }, [loadFollowCounts])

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
      if (!error && data) {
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
              flavors (
                name,
                base_style,
                makers (name, address, type, city, country, lat, lng)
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
        if (baseRows.length === 0) {
          setUserCheckIns([])
          setBadgeRefreshVersion((v) => v + 1)
          return
        }

        const [reactionsRes, commentsRes] = await Promise.all([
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
              .select('id, checkin_id, user_id, body, created_at, check_ins!inner()')
              .eq('check_ins.user_id', userId)
              .order('created_at', { ascending: true })
              .order('id')
          ),
        ])

        if (seq !== loadSeqRef.current) return

        const commentRows = Array.isArray(commentsRes.data) ? commentsRes.data : []
        const commenterIds = Array.from(
          new Set(commentRows.map((c) => c.user_id).filter(Boolean))
        )

        let profileById = new Map()
        if (commenterIds.length > 0) {
          const { data: profilesData } = await fetchAllByIds(commenterIds, (ids) =>
            supabase
              .from('profiles')
              .select('id, username, display_name')
              .in('id', ids)
              .order('id')
          )
          profileById = new Map((profilesData || []).map((p) => [p.id, p]))
        }

        if (seq !== loadSeqRef.current) return

        const reactionsByCheckIn = new Map()
        for (const r of reactionsRes.data || []) {
          const list = reactionsByCheckIn.get(r.checkin_id) || []
          list.push(r)
          reactionsByCheckIn.set(r.checkin_id, list)
        }

        const commentsByCheckIn = new Map()
        for (const c of commentRows) {
          const list = commentsByCheckIn.get(c.checkin_id) || []
          list.push({
            ...c,
            profiles: profileById.get(c.user_id) || null,
          })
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

useEffect(() => {
    if (!refreshKey) return
    void loadViewedProfile()
    void loadFollowCounts()
    void loadSocialCounts()
    void loadAllUserCheckIns()
  }, [refreshKey, loadViewedProfile, loadFollowCounts, loadSocialCounts, loadAllUserCheckIns])


  // Preserve prop reference compatibility without triggering hydration loops
  useEffect(() => {
    if (!checkIns) return
  }, [checkIns])

  const effectiveFollowingCount = isOwnProfile ? followingCountRef.current : theirFollowingCount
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
    })
  }, [
    userCheckIns,
    effectiveFollowingCount,
    effectiveReactionsGivenCount,
    effectiveCommentsGivenCount,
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

  async function handleDeleteScoop(scoopId, flavorLabel) {
    if (!isOwnProfile) return
    const confirmed = window.confirm(
      `Delete your scoop of "${flavorLabel || 'this flavor'}"? This cannot be undone.`
    )
    if (!confirmed) return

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
    new Set(userCheckIns.map((c) => c.flavors?.base_style).filter(Boolean))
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

    if (minRating !== 'all' && Number(item.rating) < Number(minRating)) {
      return false
    }

    if (makerFilter !== 'all' && item.flavors?.makers?.name !== makerFilter) {
      return false
    }

    if (vesselFilter !== 'all' && item.vessel !== vesselFilter) {
      return false
    }

    if (styleFilter !== 'all' && item.flavors?.base_style !== styleFilter) {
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
      return Number(b.rating) - Number(a.rating)
    }
    if (sortBy === 'lowest') {
      return Number(a.rating) - Number(b.rating)
    }
    return new Date(b.created_at) - new Date(a.created_at)
  })

  const stackEntries = buildScoopStackEntries(userCheckIns)

  const stackBucketScoops = selectedStackBucket
    ? stackEntries
        .filter((entry) => entry.rating.toFixed(1) === selectedStackBucket)
        .sort((a, b) => new Date(b.checkIn.created_at) - new Date(a.checkIn.created_at))
    : []

  const avgRating =
    userCheckIns.length > 0
      ? (
          userCheckIns.reduce((sum, item) => sum + Number(item.rating), 0) / userCheckIns.length
        ).toFixed(2)
      : '—'

  const topVessel = getTopValue(userCheckIns, (c) => c.vessel)
  const favoriteConeType = getTopValue(
    userCheckIns.filter((c) => (c.vessel || '').toLowerCase().includes('cone')),
    (c) => c.vessel
  )
  const topStyle = getTopValue(userCheckIns, (c) => c.flavors?.base_style)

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
  const maxBucketCount = Math.max(1, ...Object.values(ratingCounts))
  const towerScoops = [...RATING_BUCKETS].reverse()

  const activeName =
    viewedProfile?.display_name ||
    (viewedProfile?.username ? `@${viewedProfile.username}` : 'Scooper')
  const firstPossessive = isOwnProfile
    ? 'Your'
    : `${viewedProfile?.display_name || viewedProfile?.username || 'Their'}'s`
  const historyTabLabel = isOwnProfile
    ? `My Past Scoops (${userCheckIns.length})`
    : `Past Scoops (${userCheckIns.length})`

  if (loadingProfile && !viewedProfile) {
    return (
      <div className="bg-white rounded-2xl border border-pink-100 p-6 text-center text-xs text-gray-400">
        Loading scooper profile...
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {!isOwnProfile && onBack && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-pink-100 text-xs font-bold text-gray-700 hover:bg-pink-50 hover:text-pink-700 transition shadow-2xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Feed</span>
          </button>
        </div>
      )}

      {/* Profile Sub-Navigation Tabs */}
      <div className="grid grid-cols-2 gap-1.5 bg-pink-100/70 p-1 rounded-2xl border border-pink-100">
        <button
          type="button"
          onClick={() => setProfileTab('overview')}
          className={`py-2 rounded-xl text-xs font-extrabold transition ${
            profileTab === 'overview'
              ? 'bg-white text-pink-600 shadow-2xs'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          Overview
        </button>
        <button
          type="button"
          onClick={() => setProfileTab('history')}
          className={`py-2 rounded-xl text-xs font-extrabold transition ${
            profileTab === 'history'
              ? 'bg-white text-pink-600 shadow-2xs'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          {historyTabLabel}
        </button>
      </div>

      {profileTab === 'overview' ? (
        <>
          <ProfileHeaderCard
            userId={userId}
            currentUserId={currentUserId}
            profile={viewedProfile}
            isOwnProfile={isOwnProfile}
            followingIds={followingIds}
            onFollowChange={() => {
              void loadFollowCounts()
              setBadgeRefreshVersion((v) => v + 1)
              if (onFollowChange) onFollowChange()
            }}
            onProfileUpdated={() => {
              void loadViewedProfile()
              if (onProfileUpdated) onProfileUpdated()
            }}
          />

          {/* Scoop Stats Grid */}
          <section className="grid grid-cols-2 gap-2.5">
            <div className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-gray-500">Avg Scoop&apos;d Rating</p>
              <p className="text-xl font-extrabold text-pink-600 mt-1">
                {avgRating === '—' ? '—' : `${avgRating} / 5.0 🍦`}
              </p>
            </div>

            {/* Split Following / Followers Button */}
            <div className="bg-white rounded-2xl border border-pink-100 shadow-xs grid grid-cols-2 divide-x divide-pink-100 overflow-hidden">
              <button
                type="button"
                onClick={() => setFollowModalMode('following')}
                className="p-3.5 text-left hover:bg-pink-50/50 transition cursor-pointer flex flex-col justify-between"
              >
                <p className="text-[11px] font-semibold text-gray-500 flex items-center justify-between gap-1">
                  <span className="truncate">Following</span>
                  <Users className="w-3.5 h-3.5 text-pink-500 shrink-0" />
                </p>
                <p className="text-xl font-extrabold text-gray-900 mt-1">
                  {effectiveFollowingCount}
                </p>
                <p className="text-[10px] font-semibold text-pink-600 mt-0.5 truncate">
                  {isOwnProfile ? 'You follow' : 'Follows'}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setFollowModalMode('followers')}
                className="p-3.5 text-left hover:bg-pink-50/50 transition cursor-pointer flex flex-col justify-between"
              >
                <p className="text-[11px] font-semibold text-gray-500 flex items-center justify-between gap-1">
                  <span className="truncate">Followers</span>
                  <UserCheck className="w-3.5 h-3.5 text-pink-500 shrink-0" />
                </p>
                <p className="text-xl font-extrabold text-gray-900 mt-1">{followersCount}</p>
                <p className="text-[10px] font-semibold text-pink-600 mt-0.5 truncate">
                  {isOwnProfile ? 'Follow you' : 'Followed by'}
                </p>
              </button>
            </div>

            <div className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-gray-500">Most Common Vessel</p>
              <p className="text-sm font-extrabold text-gray-900 mt-1.5">
                {topVessel ? `${topVessel.label} (${topVessel.count})` : '—'}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-gray-500">Favorite Cone Type</p>
              <p className="text-sm font-extrabold text-gray-900 mt-1.5">
                {favoriteConeType ? `${favoriteConeType.label} (${favoriteConeType.count})` : '—'}
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-gray-500">Go-To Style</p>
              <p className="text-sm font-extrabold text-gray-900 mt-1.5">
                {topStyle ? topStyle.label : '—'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowWorldMapModal(true)}
              className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs text-left hover:bg-pink-50/40 transition cursor-pointer"
            >
              <p className="text-[11px] font-semibold text-gray-500 flex items-center justify-between">
                <span>Total Scoops &amp; Countries</span>
                <MapPin className="w-3.5 h-3.5 text-pink-500" />
              </p>
              <p className="text-sm font-extrabold text-gray-900 mt-1.5">
                {userCheckIns.length} scoops • {countries.size}{' '}
                {countries.size === 1 ? 'country' : 'countries'}
              </p>
              <p className="text-[10px] font-semibold text-pink-600 mt-0.5">
                Tap to view world map
              </p>
            </button>
          </section>

          {/* Scoop'd Stack */}
          <section className="bg-white rounded-2xl border border-pink-100 p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-gray-900">
                  {firstPossessive} Scoop&apos;d Stack
                </h3>
                <p className="text-[11px] text-gray-500">
                  Tap any scoop tier to see those rated ice creams
                </p>
              </div>
              <span className="text-xs font-bold text-pink-600">{stackEntries.length} scoops</span>
            </div>

            {loadingScoops && userCheckIns.length === 0 ? (
              <p className="text-xs text-gray-400">Loading scoops...</p>
            ) : stackEntries.length === 0 ? (
              <p className="text-xs text-gray-400">
                {isOwnProfile
                  ? 'Log a scoop to start stacking your cone tower.'
                  : 'No scoops logged yet.'}
              </p>
            ) : (
              <div className="flex flex-col items-center pt-1">
                <div className="w-full max-w-xs flex flex-col items-center -space-y-1.5">
                  {towerScoops.map((bucket) => {
                    const bucketIdx = RATING_BUCKETS.indexOf(bucket)
                    const count = ratingCounts[bucket] || 0
                    const ratio = count / maxBucketCount
                    const widthPct = count > 0 ? Math.round(52 + ratio * 44) : 44
                    const colorClass = SCOOP_COLORS[bucketIdx] || SCOOP_COLORS[5]
                    const isSelected = selectedStackBucket === bucket

                    return (
                      <button
                        key={bucket}
                        type="button"
                        onClick={() =>
                          setSelectedStackBucket((prev) => (prev === bucket ? null : bucket))
                        }
                        style={{ width: `${widthPct}%` }}
                        className={`h-8 rounded-full border px-3 flex items-center justify-between text-xs font-bold transition-all cursor-pointer hover:brightness-95 ${colorClass} ${
                          count === 0 ? 'opacity-50' : 'shadow-2xs'
                        } ${
                          isSelected ? 'ring-2 ring-pink-600 ring-offset-2 scale-[1.02] z-10' : ''
                        }`}
                      >
                        <span className="tabular-nums">{bucket}</span>
                        <span className="tabular-nums">
                          {count} {count === 1 ? 'scoop' : 'scoops'}
                        </span>
                      </button>
                    )
                  })}
                </div>

                {/* Waffle Cone Base */}
                <div
                  className="w-0 h-0 mt-1 border-l-[68px] border-l-transparent border-r-[68px] border-r-transparent border-t-[92px] border-t-amber-500 drop-shadow-xs"
                  aria-hidden="true"
                />
              </div>
            )}

            {/* Selected Rating Tier Drill-Down List */}
            {selectedStackBucket && (
              <div className="pt-3 border-t border-pink-100 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-extrabold text-gray-900">
                      {selectedStackBucket} Rated Ice Creams ({stackBucketScoops.length})
                    </h4>
                    <p className="text-[11px] text-gray-500">
                      Every scoop rated {selectedStackBucket} / 5.0
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedStackBucket(null)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-200 text-[11px] font-bold text-gray-600 hover:bg-gray-50"
                  >
                    <X className="w-3 h-3" /> Close
                  </button>
                </div>

                {stackBucketScoops.length === 0 ? (
                  <p className="text-xs text-gray-400 py-3 text-center">
                    No ice creams rated {selectedStackBucket} yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {stackBucketScoops.map((entry) => {
                      const { checkIn: item, flavorName, baseStyle, rating, isCombo } = entry
                      const formattedAddress = formatStoreAddress(item)

                      return (
                        <div
                          key={entry.stackId}
                          className="rounded-xl border border-pink-100/80 bg-pink-50/20 p-3 flex items-start gap-3"
                        >
                          {item.photo_url ? (
                            <img
                              src={item.photo_url}
                              alt={flavorName}
                              className="w-12 h-12 rounded-lg object-cover shrink-0 border border-pink-100"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-pink-100/70 text-pink-500 flex items-center justify-center text-base shrink-0">
                              🍦
                            </div>
                          )}

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <p className="text-xs font-extrabold text-gray-900 truncate">
                                    {flavorName}
                                  </p>
                                  {isCombo && (
                                    <span className="px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-bold text-pink-700 shrink-0">
                                      Combo Scoop
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] font-medium text-pink-600 truncate">
                                  {item.flavors?.makers?.name}
                                  {formattedAddress ? ` • ${formattedAddress}` : ''}
                                </p>
                              </div>
                              <span className="px-2 py-0.5 rounded-lg bg-pink-100 text-pink-700 font-extrabold text-[11px] shrink-0">
                                {rating.toFixed(1)} / 5.0
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-gray-500">
                              {baseStyle && (
                                <span className="px-1.5 py-0.5 rounded bg-pink-50 border border-pink-200 text-pink-700 font-medium">
                                  {baseStyle}
                                </span>
                              )}
                              {item.vessel && (
                                <span className="px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
                                  {item.vessel}
                                </span>
                              )}
                              {item.created_at && (
                                <span>
                                  {new Date(item.created_at).toLocaleDateString(undefined, {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                  })}
                                </span>
                              )}
                            </div>

                            {item.comment && (
                              <p className="text-xs text-gray-700">{item.comment}</p>
                            )}

                            {Array.isArray(item.tasting_notes) && item.tasting_notes.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {item.tasting_notes.map((tag) => (
                                  <span
                                    key={tag}
                                    className="px-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-medium text-amber-900"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            )}

                            {isOwnProfile && (
                              <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-pink-100/70">
                                <button
                                  type="button"
                                  onClick={() => setEditingScoop(item)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-[11px] font-bold text-gray-700 hover:bg-pink-50 hover:border-pink-200 hover:text-pink-700 transition"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingId === item.id}
                                  onClick={() => handleDeleteScoop(item.id, flavorName)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-[11px] font-bold text-red-600 hover:bg-red-50 hover:border-red-200 transition disabled:opacity-50"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{deletingId === item.id ? 'Deleting...' : 'Delete'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Award Badges */}
          <BadgesSection
            checkIns={userCheckIns}
            followingCount={effectiveFollowingCount}
            reactionsGivenCount={effectiveReactionsGivenCount}
            commentsGivenCount={effectiveCommentsGivenCount}
            refreshVersion={badgeRefreshVersion}
            unseenBadgeKeys={isOwnProfile ? unseenBadgeKeys : []}
            onMarkBadgesSeen={isOwnProfile ? onMarkBadgesSeen : undefined}
          />
        </>
      ) : (
        /* Past Scoops Tab with Filtering */
        <section className="bg-white rounded-2xl border border-pink-100 p-5 shadow-xs space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-gray-900">
                {isOwnProfile ? 'My Past Scoops' : `${firstPossessive} Past Scoops`}
              </h3>
              <p className="text-[11px] text-gray-500">
                Showing {sortedCheckIns.length} of {userCheckIns.length} scoops
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowFilters(!showFilters)}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1 transition ${
                  showFilters || activeFilterCount > 0
                    ? 'bg-pink-50 border-pink-200 text-pink-700'
                    : 'bg-gray-50 border-gray-200 text-gray-600'
                }`}
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-pink-500 text-white text-[10px]">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Search + Sort Row */}
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={isOwnProfile ? 'Search your Scoops!' : 'Search scoops...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-7 py-2 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-pink-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl text-[11px] font-semibold shrink-0">
              <button
                type="button"
                onClick={() => setSortBy('recent')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  sortBy === 'recent' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500'
                }`}
              >
                Recent
              </button>
              <button
                type="button"
                onClick={() => setSortBy('highest')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  sortBy === 'highest' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500'
                }`}
              >
                Top Rated
              </button>
              <button
                type="button"
                onClick={() => setSortBy('lowest')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  sortBy === 'lowest' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-500'
                }`}
              >
                Lowest
              </button>
            </div>
          </div>

          {/* Collapsible Multi-Filter Drawer */}
          {showFilters && (
            <div className="p-3 rounded-xl bg-pink-50/40 border border-pink-100 space-y-2.5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wide text-gray-500 mb-1">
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
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                        minRating === opt.val
                          ? 'bg-pink-500 text-white border-pink-500'
                          : 'bg-white text-gray-600 border-gray-200 hover:bg-pink-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <SearchableFilterSelect
                  label="Maker / Parlor"
                  allLabel="All Makers & Parlors"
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
            <p className="text-xs text-gray-400 py-4 text-center">
              Loading past scoops...
            </p>
          ) : userCheckIns.length === 0 ? (
            <p className="text-xs text-gray-400 py-4 text-center">
              {isOwnProfile
                ? "You haven't logged any scoops yet."
                : 'No scoops logged yet.'}
            </p>
          ) : sortedCheckIns.length === 0 ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-xs text-gray-500">No scoops match your current filters.</p>
              <button
                type="button"
                onClick={resetFilters}
                className="px-3 py-1.5 rounded-xl bg-pink-500 text-white text-xs font-bold hover:bg-pink-600"
              >
                Clear Filters
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {sortedCheckIns.map((item) => {
                const summaryTitle = getCheckInSummaryTitle(item)
                const flavorEntries = getCheckInFlavorEntries(item)
                const isIndividualBreakdown =
                  item?.flavor_breakdown?.mode === 'individual' &&
                  flavorEntries.length > 1
                const displayedRating = isIndividualBreakdown
                  ? formatCheckInRating(
                      flavorEntries.reduce((sum, f) => sum + Number(f.rating || 0), 0) /
                        flavorEntries.length
                    )
                  : formatCheckInRating(item.rating)

                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-pink-100/80 bg-pink-50/20 p-3 flex items-start gap-3"
                  >
                    {item.photo_url ? (
                      <img
                        src={item.photo_url}
                        alt={summaryTitle}
                        className="w-14 h-14 rounded-lg object-cover shrink-0 border border-pink-100"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-lg bg-pink-100/70 text-pink-500 flex items-center justify-center text-lg shrink-0">
                        🍦
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <ScoopEntryHeader item={item} />
                        <span className="px-2 py-0.5 rounded-lg bg-pink-100 text-pink-700 font-extrabold text-[11px] shrink-0">
                          {isIndividualBreakdown ? `Avg ${displayedRating}` : displayedRating} / 5.0
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-gray-500">
                        {item.flavors?.base_style && (
                          <span className="px-1.5 py-0.5 rounded bg-pink-50 border border-pink-200 text-pink-700 font-medium">
                            {item.flavors.base_style}
                          </span>
                        )}
                        {item.vessel && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
                            {item.vessel}
                          </span>
                        )}
                        {item.created_at && (
                          <span>
                            {new Date(item.created_at).toLocaleDateString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </span>
                        )}
                      </div>

                      {item.comment && (
                        <p className="text-xs text-gray-700">{item.comment}</p>
                      )}

                      {Array.isArray(item.tasting_notes) && item.tasting_notes.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {item.tasting_notes.map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-medium text-amber-900"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <PastScoopSocialRow
                        item={item}
                        summaryTitle={summaryTitle}
                        currentUserId={currentUserId}
                        onSelectUser={onSelectUser}
                        onOpenReactions={(checkInId, title) =>
                          setReactionsTarget({ checkInId, title })
                        }
                        onMutated={() => {
                          void loadAllUserCheckIns()
                          void loadSocialCounts()
                          void loadFollowCounts()
                          if (onRefreshFeed) {
                            onRefreshFeed()
                          }
                        }}
                      />

                      {/* Edit & Delete Actions (Own Profile Only) */}
                      {isOwnProfile && (
                        <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-pink-100/70">
                          <button
                            type="button"
                            onClick={() => setEditingScoop(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-[11px] font-bold text-gray-700 hover:bg-pink-50 hover:border-pink-200 hover:text-pink-700 transition"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === item.id}
                            onClick={() => handleDeleteScoop(item.id, summaryTitle)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-[11px] font-bold text-red-600 hover:bg-red-50 hover:border-red-200 transition disabled:opacity-50"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{deletingId === item.id ? 'Deleting...' : 'Delete'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      )}

      {followModalMode && (
        <FollowingListModal
          targetUserId={userId}
          targetLabel={activeName}
          mode={followModalMode}
          currentUserId={currentUserId}
          followingIds={followingIds}
          onFollowChange={() => {
            void loadFollowCounts()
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
