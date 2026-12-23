import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getCheckInFlavorEntries } from '../lib/flavorBreakdown'
import { formatStoreAddress, isCheckInAtHome, SCOOPD_AT_HOME_LABEL } from './LogScoopModal'
import ScoopReactionsModal from './ScoopReactionsModal'
import { getCheckInTags } from '../lib/checkinTags'
import {
  MessageCircle,
  Send,
  Pencil,
  Trash2,
  Home,
  MoreVertical,
  Award,
  ChevronLeft,
  ChevronRight,
  X,
  MapPin,
  Maximize2,
  Sparkles,
  UserPlus,
} from 'lucide-react'

function formatCheckInRating(value) {
  const num = Number(value ?? 0)
  if (!Number.isFinite(num)) return '0.0'
  const roundedTwo = Math.round(num * 100) / 100
  const hasHundredths = Math.round(roundedTwo * 100) % 10 !== 0
  return hasHundredths ? roundedTwo.toFixed(2) : roundedTwo.toFixed(1)
}

function formatScoopDate(value) {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function getBadgeTierLabel(badge) {
  if (!badge) return null
  const totalTiers = Number(
    badge.totalTiers ?? (Array.isArray(badge.tiers) ? badge.tiers.length : 1)
  )
  const isTiered =
    badge.isTiered === true ||
    (Number.isFinite(totalTiers) && totalTiers > 1) ||
    String(badge.key || '').includes(':tier:')

  if (!isTiered) return null

  const level = Number(badge.tierLevel ?? badge.tier_level)
  if (!Number.isFinite(level) || level <= 0) return null

  if (Number.isFinite(totalTiers) && totalTiers > 1) {
    return `Tier ${level}/${totalTiers}`
  }
  return `Tier ${level}`
}

function getBadgeDetailCopy(badge) {
  if (!badge) return ''
  const base =
    badge.description ||
    badge.unlockReason ||
    badge.reason ||
    badge.category ||
    'Milestone badge attributed to this check-in.'
  const tierLabel = getBadgeTierLabel(badge)
  return tierLabel ? `${base} (${tierLabel})` : base
}

function normalizeInitialTags(item) {
  const raw = Array.isArray(item?.tagged_users)
    ? item.tagged_users
    : Array.isArray(item?.check_in_tags)
      ? item.check_in_tags
      : []

  return raw
    .map((entry) => {
      const profile = entry?.profiles || entry?.tagged_user || entry
      const id = entry?.tagged_user_id || profile?.id || entry?.id
      if (!id) return null
      return {
        id,
        username: profile?.username || entry?.username || 'scooper',
        display_name: profile?.display_name || entry?.display_name || '',
        avatar_url: profile?.avatar_url || entry?.avatar_url || null,
      }
    })
    .filter(Boolean)
}

export default function ScoopCard({
  item,
  flavorStats,
  badgesByCheckInId = null,
  currentUserId,
  onUpdated,
  onEdit,
  onSelectUser,
  onSelectParlorDetail,
  popoutOnly = false, // Show just the popped-out card, with no card in the page behind it
  onClosePopout,
}) {
  const [showComments, setShowComments] = useState(false)
  const [showReactionsModal, setShowReactionsModal] = useState(false)
  const [showPhotoLightbox, setShowPhotoLightbox] = useState(false)
  const [showExpandedCard, setShowExpandedCard] = useState(popoutOnly)
  const [showBadgeDetail, setShowBadgeDetail] = useState(false)
  const [showAllExpandedBadges, setShowAllExpandedBadges] = useState(false)
  const [expandedBadgeKey, setExpandedBadgeKey] = useState(null) // Badge whose details are open in the pop-out
  const [commentText, setCommentText] = useState('')
  const [postingComment, setPostingComment] = useState(false)
  const [reacting, setReacting] = useState(false)
  const [menuLocation, setMenuLocation] = useState(null) // null | 'card' | 'modal'
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [activeBadgeIndex, setActiveBadgeIndex] = useState(0)
  const [taggedUsers, setTaggedUsers] = useState(() => normalizeInitialTags(item))

  const serverReactions = Array.isArray(item.reactions) ? item.reactions : []
  const [optimisticReactions, setOptimisticReactions] = useState(serverReactions)

  useEffect(() => {
    setOptimisticReactions(Array.isArray(item.reactions) ? item.reactions : [])
  }, [item.id, item.reactions])

  useEffect(() => {
    const preloaded = normalizeInitialTags(item)
    setTaggedUsers(preloaded)

    if (
      preloaded.length > 0 ||
      Array.isArray(item?.tagged_users) ||
      Array.isArray(item?.check_in_tags) ||
      !item?.id
    ) {
      return
    }

    let active = true
    const rows = getCheckInTags(item)
    if (!active || !Array.isArray(rows)) return
    const mapped = rows
      .map((r) => {
        const p = r?.profiles || r?.tagged_profile || r
        const id = r?.tagged_user_id || p?.id
        if (!id) return null
        return {
          id,
          username: p?.username || r?.username || 'scooper',
          display_name: p?.display_name || r?.display_name || '',
          avatar_url: p?.avatar_url || null,
        }
      })
      .filter(Boolean)
    setTaggedUsers(mapped)

    return () => {
      active = false
    }
  }, [item])

  const cardMenuRef = useRef(null)
  const modalMenuRef = useRef(null)
  const scoopBtnPressTimerRef = useRef(null)
  const scoopBtnPressTriggeredRef = useRef(false)
  const badgeTouchStartXRef = useRef(null)

  useEffect(() => {
    if (!menuLocation) return
    function handleOutsideClick(e) {
      const activeRef = menuLocation === 'modal' ? modalMenuRef : cardMenuRef
      if (activeRef.current && !activeRef.current.contains(e.target)) {
        setMenuLocation(null)
        setConfirmingDelete(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [menuLocation])

  useEffect(() => {
    return () => {
      if (scoopBtnPressTimerRef.current) clearTimeout(scoopBtnPressTimerRef.current)
    }
  }, [])

  const hasAnyModalOpen = showExpandedCard || showPhotoLightbox || showReactionsModal

  useEffect(() => {
    if (!hasAnyModalOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [hasAnyModalOpen])

  useEffect(() => {
    if (!showPhotoLightbox && !showExpandedCard) return
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        if (showPhotoLightbox) setShowPhotoLightbox(false)
        else if (showExpandedCard) closeExpandedCard()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showPhotoLightbox, showExpandedCard])

  const reactions = optimisticReactions
  const comments = Array.isArray(item.comments) ? item.comments : []
  const hasScooped = reactions.some((r) => r.user_id === currentUserId)
  const isOwner = item.user_id === currentUserId

  const rawBadges = Array.isArray(item.earned_badges)
    ? item.earned_badges
    : Array.isArray(badgesByCheckInId?.[item.id])
      ? badgesByCheckInId[item.id]
      : []
  const earnedBadges = rawBadges.filter(
    (b) => b && b.category !== 'Social & Community Badges'
  )

  const safeBadgeIndex =
    earnedBadges.length > 0 ? activeBadgeIndex % earnedBadges.length : 0
  const activeBadge = earnedBadges[safeBadgeIndex] || null
  const hasMultipleBadges = earnedBadges.length > 1

  const flavorAvg =
    flavorStats && flavorStats.count > 0 ? flavorStats.avg : null

  const flavorEntries = getCheckInFlavorEntries(item)
  const isIndividualBreakdown =
    item?.flavor_breakdown?.mode === 'individual' && flavorEntries.length > 1
  const isCombo =
    item?.flavor_breakdown?.mode === 'combo' ||
    (!item?.flavor_breakdown?.mode && Boolean(item.flavors?.name?.includes(' + ')))
  const atHome = isCheckInAtHome(item)
  const formattedAddress = atHome ? '' : formatStoreAddress(item)
  const makerName = item.flavors?.makers?.name || ''
  const scoopDateLabel = formatScoopDate(item.created_at)
  const scoopTitle =
    item.flavors?.name ||
    (flavorEntries.length > 1
      ? flavorEntries.map((f) => f.name).join(' + ')
      : flavorEntries[0]?.name || 'Scoop')

  const displayedCheckInRating = isIndividualBreakdown
    ? formatCheckInRating(
        flavorEntries.reduce((sum, f) => sum + Number(f.rating || 0), 0) /
          flavorEntries.length
      )
    : formatCheckInRating(item.rating)

  function openExpandedCard() {
    setMenuLocation(null)
    setConfirmingDelete(false)
    setShowExpandedCard(true)
  }

  function closeExpandedCard() {
    setMenuLocation(null)
    setExpandedBadgeKey(null)
    setConfirmingDelete(false)
    setShowExpandedCard(false)
    onClosePopout?.()
  }

  function handlePrevBadge(e) {
    e?.stopPropagation?.()
    if (earnedBadges.length <= 1) return
    setShowBadgeDetail(false)
    setActiveBadgeIndex((prev) => (prev - 1 + earnedBadges.length) % earnedBadges.length)
  }

  function handleNextBadge(e) {
    e?.stopPropagation?.()
    if (earnedBadges.length <= 1) return
    setShowBadgeDetail(false)
    setActiveBadgeIndex((prev) => (prev + 1) % earnedBadges.length)
  }

  function handleBadgeTouchStart(e) {
    const touch = e.touches?.[0]
    if (!touch) return
    badgeTouchStartXRef.current = touch.clientX
  }

  function handleBadgeTouchEnd(e) {
    const startX = badgeTouchStartXRef.current
    badgeTouchStartXRef.current = null
    const touch = e.changedTouches?.[0]
    if (startX == null || !touch || earnedBadges.length <= 1) return
    const deltaX = touch.clientX - startX
    if (Math.abs(deltaX) < 36) return
    e.stopPropagation()
    if (deltaX < 0) handleNextBadge()
    else handlePrevBadge()
  }

  function clearScoopBtnPressTimer() {
    if (scoopBtnPressTimerRef.current) {
      clearTimeout(scoopBtnPressTimerRef.current)
      scoopBtnPressTimerRef.current = null
    }
  }

  function handleScoopBtnPointerDown(e) {
    e.stopPropagation()
    scoopBtnPressTriggeredRef.current = false
    clearScoopBtnPressTimer()
    scoopBtnPressTimerRef.current = setTimeout(() => {
      scoopBtnPressTriggeredRef.current = true
      setShowReactionsModal(true)
    }, 450)
  }

  function handleOpenParlor(e) {
    e.stopPropagation()
    if (!onSelectParlorDetail) return
    closeExpandedCard()
    onSelectParlorDetail(item)
  }

  function handleOpenPhoto(e) {
    e.stopPropagation()
    if (!item.photo_url) return
    setShowPhotoLightbox(true)
  }

  function handleCardClick(e) {
    if (e.target.closest('button, a, input, textarea, select, form, img')) return
    openExpandedCard()
  }

  async function handleToggleScoop() {
    if (reacting || !currentUserId) return
    setReacting(true)

    const previousReactions = reactions
    const nextHasScooped = !hasScooped
    const nextReactions = nextHasScooped
      ? [
          ...previousReactions,
          { id: `optimistic-${currentUserId}`, user_id: currentUserId },
        ]
      : previousReactions.filter((r) => r.user_id !== currentUserId)

    setOptimisticReactions(nextReactions)

    try {
      const { error } = nextHasScooped
        ? await supabase
            .from('reactions')
            .insert({ checkin_id: item.id, user_id: currentUserId })
        : await supabase
            .from('reactions')
            .delete()
            .eq('checkin_id', item.id)
            .eq('user_id', currentUserId)

      if (error) {
        setOptimisticReactions(previousReactions)
        return
      }
      onUpdated?.()
    } catch {
      setOptimisticReactions(previousReactions)
    } finally {
      setReacting(false)
    }
  }

  async function handleDeleteLog() {
    if (!isOwner || deleting) return
    setDeleting(true)
    try {
      const { error } = await supabase
        .from('check_ins')
        .delete()
        .eq('id', item.id)
        .eq('user_id', currentUserId)

      if (!error) {
        closeExpandedCard()
        onUpdated?.()
      }
    } finally {
      setDeleting(false)
    }
  }

  async function handleAddComment(e) {
    e.preventDefault()
    const body = commentText.trim()
    if (!body || postingComment) return
    setPostingComment(true)
    try {
      const { error } = await supabase.from('comments').insert({
        checkin_id: item.id,
        user_id: currentUserId,
        body,
      })
      if (!error) {
        setCommentText('')
        setShowComments(true)
        onUpdated?.()
      }
    } finally {
      setPostingComment(false)
    }
  }

  function renderTaggedUsersRow({ closeModalOnClick = false } = {}) {
    if (!Array.isArray(taggedUsers) || taggedUsers.length === 0) return null
    return (
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500">
          <UserPlus className="w-3 h-3 text-pink-500" />
          <span>With</span>
        </span>
        {taggedUsers.map((user) => (
          <button
            key={user.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              if (closeModalOnClick) closeExpandedCard()
              onSelectUser && onSelectUser(user.id)
            }}
            className="px-2 py-0.5 rounded-full bg-pink-50/80 hover:bg-pink-100 border border-pink-200/80 text-[11px] font-bold text-pink-700 transition"
          >
            {user.display_name || `@${user.username}`}
          </button>
        ))}
      </div>
    )
  }

  function renderAuthorSummary({ onUserClick } = {}) {
    const authorLabel = item.profiles?.display_name || `@${item.profiles?.username || 'scooper'}`
    return (
      <div className="min-w-0">
        <p className="text-xs text-gray-500">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onUserClick?.()
              onSelectUser && onSelectUser(item.user_id)
            }}
            className="font-bold text-gray-800 hover:text-pink-600 hover:underline focus:outline-none"
          >
            {authorLabel}
          </button>{' '}
          {isIndividualBreakdown ? (
            <>
              logged <strong className="text-gray-900">{flavorEntries.length} flavors</strong>
            </>
          ) : (
            <>
              logged{' '}
              <strong className="text-gray-900">
                {item.flavors?.name || flavorEntries[0]?.name || scoopTitle}
              </strong>
            </>
          )}
        </p>
        {scoopDateLabel && (
          <p className="text-[11px] text-gray-400 mt-0.5">{scoopDateLabel}</p>
        )}
      </div>
    )
  }

  function renderOverflowMenu(location = 'card') {
    if (!isOwner) return null
    const isOpen = menuLocation === location
    const ref = location === 'modal' ? modalMenuRef : cardMenuRef

    return (
      <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          aria-label="Scoop options"
          aria-expanded={isOpen}
          onClick={() => {
            setConfirmingDelete(false)
            setMenuLocation((prev) => (prev === location ? null : location))
          }}
          className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800 transition"
        >
          <MoreVertical className="w-4 h-4" />
        </button>

        {isOpen && (
          <div className="absolute right-0 mt-1 w-40 rounded-xl bg-white border border-pink-100 shadow-lg py-1 z-30 text-xs">
            {!confirmingDelete ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    closeExpandedCard()
                    onEdit({ ...item, tagged_users: taggedUsers })
                  }}
                  className="w-full px-3 py-2 text-left text-gray-700 hover:bg-pink-50/70 font-semibold flex items-center gap-2"
                >
                  <Pencil className="w-3.5 h-3.5 text-gray-500" />
                  <span>Edit scoop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="w-full px-3 py-2 text-left text-red-600 hover:bg-red-50 font-semibold flex items-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete scoop</span>
                </button>
              </>
            ) : (
              <div className="px-2.5 py-2 space-y-1.5">
                <p className="text-[11px] font-bold text-gray-800">Delete this log?</p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleDeleteLog}
                    disabled={deleting}
                    className="flex-1 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold disabled:opacity-50"
                  >
                    {deleting ? 'Deleting...' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingDelete(false)
                      setMenuLocation(null)
                    }}
                    disabled={deleting}
                    className="px-2 py-1 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 text-[11px] font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  function renderParlorLine() {
    const hasParlorAction = Boolean(onSelectParlorDetail) && (makerName || formattedAddress)
    return (
      <div className="text-xs font-medium leading-relaxed flex items-center gap-1.5 flex-wrap">
        {makerName && (
          <button
            type="button"
            onClick={handleOpenParlor}
            className="text-pink-600 hover:underline text-left font-semibold"
            title="View parlor map, stats, and flavors"
          >
            {makerName}
          </button>
        )}
        {atHome ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-900 font-bold text-[11px]">
            <Home className="w-3 h-3 text-amber-700" />
            <span>{item.location_label || SCOOPD_AT_HOME_LABEL}</span>
          </span>
        ) : formattedAddress ? (
          hasParlorAction ? (
            <button
              type="button"
              onClick={handleOpenParlor}
              className="text-pink-600 hover:underline text-left inline-flex items-center gap-0.5"
              title="Open parlor map and stats"
            >
              <span>• {formattedAddress}</span>
            </button>
          ) : (
            <span className="text-pink-600">• {formattedAddress}</span>
          )
        ) : null}
      </div>
    )
  }

  function renderActionBar() {
    return (
      <div className="flex items-center gap-2 pt-2 border-t border-gray-100">
        <div
          onPointerDown={handleScoopBtnPointerDown}
          onPointerUp={clearScoopBtnPressTimer}
          onPointerLeave={clearScoopBtnPressTimer}
          onPointerCancel={clearScoopBtnPressTimer}
          onContextMenu={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setShowReactionsModal(true)
          }}
          className={`inline-flex items-center rounded-full text-xs font-bold border transition overflow-hidden select-none ${
            hasScooped
              ? 'bg-pink-500 text-white border-pink-500'
              : 'bg-pink-50/70 text-pink-700 border-pink-200'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              if (scoopBtnPressTriggeredRef.current) {
                scoopBtnPressTriggeredRef.current = false
                return
              }
              handleToggleScoop()
            }}
            disabled={reacting}
            className={`px-3 py-1.5 transition ${
              hasScooped ? 'hover:bg-pink-600' : 'hover:bg-pink-100'
            }`}
          >
            Scoop! 🍦
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              if (scoopBtnPressTriggeredRef.current) {
                scoopBtnPressTriggeredRef.current = false
                return
              }
              setShowReactionsModal(true)
            }}
            title="See who clicked Scoop!"
            className={`pr-3 pl-2 py-1.5 border-l transition ${
              hasScooped
                ? 'border-pink-400/70 hover:bg-pink-600'
                : 'border-pink-200 hover:bg-pink-100'
            }`}
          >
            {reactions.length}
          </button>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setShowComments(!showComments)
          }}
          className="px-3 py-1.5 rounded-full text-xs font-semibold border border-gray-200 text-gray-600 hover:bg-gray-50 flex items-center gap-1.5"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>{comments.length}</span>
        </button>

        {taggedUsers.length > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              openExpandedCard()
            }}
            title="View tagged scoopers"
            className="ml-auto px-2.5 py-1.5 rounded-full text-[11px] font-bold border border-pink-100 bg-pink-50/50 text-pink-700 hover:bg-pink-50 flex items-center gap-1"
          >
            <UserPlus className="w-3 h-3" />
            <span>{taggedUsers.length}</span>
          </button>
        )}
      </div>
    )
  }

  const expandedBadgesToShow = showAllExpandedBadges
    ? earnedBadges
    : earnedBadges.slice(0, 6)
  const openExpandedBadge =
    expandedBadgesToShow.find((badge) => (badge.key || badge.id) === expandedBadgeKey) || null

  return (
    <>
      {!popoutOnly && (
        <article
          onClick={handleCardClick}
          className="bg-white rounded-2xl border border-pink-100 p-4 shadow-xs space-y-2.5 cursor-pointer hover:border-pink-200 transition"
        >
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              {renderAuthorSummary()}

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-2.5 py-1 rounded-xl bg-pink-50 text-pink-600 font-extrabold text-xs">
                  {isIndividualBreakdown ? `Avg ${displayedCheckInRating}` : displayedCheckInRating} / 5.0 🍦
                </span>
                {renderOverflowMenu('card')}
              </div>
            </div>

            {isIndividualBreakdown ? (
              <div className="flex flex-wrap gap-1.5">
                {flavorEntries.map((entry) => (
                  <span
                    key={entry.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-xs font-semibold text-gray-800"
                  >
                    <span>{entry.name}</span>
                    <span className="text-pink-600 font-extrabold shrink-0">
                      {Number(entry.rating).toFixed(1)}★
                    </span>
                  </span>
                ))}
              </div>
            ) : (
              isCombo && (
                <span className="inline-block px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-bold text-pink-700">
                  Combo Scoop
                </span>
              )
            )}

            {renderParlorLine()}
            {renderTaggedUsersRow()}

            {flavorAvg && (
              <button
                type="button"
                onClick={handleOpenParlor}
                className="text-[11px] text-amber-800 hover:underline font-semibold text-left"
                title="Open parlor map and stats"
              >
                Flavor avg: {flavorAvg} ★ ({flavorStats.count}{' '}
                {flavorStats.count === 1 ? 'scoop' : 'scoops'})
              </button>
            )}
          </div>

          {activeBadge && (
            <div
              onTouchStart={handleBadgeTouchStart}
              onTouchEnd={handleBadgeTouchEnd}
              className="rounded-xl bg-gradient-to-r from-pink-100/90 via-rose-50 to-pink-100/75 border border-pink-300/90 border-l-4 border-l-[#3b2016] px-3 py-2 shadow-2xs space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setShowBadgeDetail((prev) => !prev)
                  }}
                  aria-expanded={showBadgeDetail}
                  title="View badge details"
                  className="flex items-center gap-2 min-w-0 text-left group"
                >
                  <span
                    aria-hidden="true"
                    className="w-7 h-7 rounded-lg bg-white border border-pink-200 flex items-center justify-center text-base shrink-0 shadow-2xs"
                  >
                    {activeBadge.emoji || '🏅'}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[9.5px] font-extrabold uppercase tracking-wider text-[#5c3626] flex items-center gap-1 leading-none">
                      <Award className="w-3 h-3 shrink-0 text-[#3b2016]" />
                      <span>
                        {hasMultipleBadges ? 'Badges Unlocked' : 'Badge Unlocked'}
                      </span>
                    </p>
                    <p className="text-xs font-extrabold text-[#2c1810] truncate mt-0.5 group-hover:underline">
                      {activeBadge.name}
                    </p>
                  </div>
                </button>

                {hasMultipleBadges && (
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[10px] font-extrabold text-[#5c3626] tabular-nums mr-0.5">
                      {safeBadgeIndex + 1}/{earnedBadges.length}
                    </span>
                    <button
                      type="button"
                      onClick={handlePrevBadge}
                      aria-label="Previous unlocked badge"
                      title="Previous badge"
                      className="w-6 h-6 rounded-full bg-white/90 hover:bg-white border border-pink-200 text-[#2c1810] flex items-center justify-center transition"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNextBadge}
                      aria-label="Next unlocked badge"
                      title="Next badge"
                      className="w-6 h-6 rounded-full bg-[#2c1810] hover:bg-[#3b2016] text-pink-50 flex items-center justify-center transition"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {showBadgeDetail && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="rounded-lg bg-white/85 border border-pink-200/80 px-2.5 py-1.5 text-[11px] text-[#3b2016] flex items-start gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#5c3626]" />
                  <span>{getBadgeDetailCopy(activeBadge)}</span>
                </div>
              )}
            </div>
          )}

          {item.photo_url && (
            <div className="relative group" onClick={handleOpenPhoto}>
              <img
                src={item.photo_url}
                alt={scoopTitle}
                title="Click to view full photo"
                className="w-full h-52 object-cover rounded-xl cursor-zoom-in"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-2 right-2 p-1.5 rounded-lg bg-black/55 text-white opacity-90 group-hover:opacity-100 transition"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </span>
            </div>
          )}

          {item.comment && <p className="text-sm text-gray-700">{item.comment}</p>}

          {Array.isArray(item.tasting_notes) && item.tasting_notes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {item.tasting_notes.map((tag) => (
                <span
                  key={tag}
                  className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-900"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {renderActionBar()}

          {showComments && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="pt-2 space-y-2 border-t border-gray-100"
            >
              {comments.length === 0 ? (
                <p className="text-xs text-gray-400">No comments yet. Add the first note below.</p>
              ) : (
                <ul className="space-y-1.5">
                  {comments.map((c) => (
                    <li key={c.id} className="text-xs bg-gray-50 rounded-xl px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onSelectUser && onSelectUser(c.user_id)}
                        className="font-bold text-gray-800 hover:text-pink-600 hover:underline focus:outline-none"
                      >
                        @{c.profiles?.username || 'scooper'}
                      </button>
                      <span className="font-bold text-gray-800">: </span>
                      <span className="text-gray-700">{c.body}</span>
                    </li>
                  ))}
                </ul>
              )}

              <form onSubmit={handleAddComment} className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Write a comment..."
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  className="flex-1 px-3 py-1.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-pink-400"
                />
                <button
                  type="submit"
                  disabled={postingComment || !commentText.trim()}
                  className="px-3 py-1.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-xs font-semibold disabled:opacity-40 flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          )}
        </article>
      )}

      {/* Popped-out Expanded Scoop Card */}
      {showExpandedCard && (
        <div
          onClick={closeExpandedCard}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-3xl border border-pink-100 shadow-2xl p-5 space-y-3.5 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2">
              {renderAuthorSummary({ onUserClick: closeExpandedCard })}

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="px-2.5 py-1 rounded-xl bg-pink-50 text-pink-600 font-extrabold text-xs">
                  {isIndividualBreakdown ? `Avg ${displayedCheckInRating}` : displayedCheckInRating} / 5.0 🍦
                </span>
                {renderOverflowMenu('modal')}
                <button
                  type="button"
                  onClick={closeExpandedCard}
                  aria-label="Close expanded card"
                  className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-800 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isIndividualBreakdown ? (
              <div className="flex flex-wrap gap-1.5">
                {flavorEntries.map((entry) => (
                  <span
                    key={entry.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-xs font-semibold text-gray-800"
                  >
                    <span>{entry.name}</span>
                    <span className="text-pink-600 font-extrabold shrink-0">
                      {Number(entry.rating).toFixed(1)}★
                    </span>
                  </span>
                ))}
              </div>
            ) : (
              isCombo && (
                <span className="inline-block px-2 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-bold text-pink-700">
                  Combo Scoop
                </span>
              )
            )}

            <div className="flex items-center justify-between gap-2 flex-wrap">
              {renderParlorLine()}
              {onSelectParlorDetail && (makerName || formattedAddress) && (
                <button
                  type="button"
                  onClick={handleOpenParlor}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-pink-50 hover:bg-pink-100 text-pink-700 text-[11px] font-bold transition"
                >
                  <MapPin className="w-3 h-3" />
                  <span>Map & Stats</span>
                </button>
              )}
            </div>

            {renderTaggedUsersRow({ closeModalOnClick: true })}

            {flavorAvg && (
              <p className="text-[11px] text-amber-800 font-semibold">
                Flavor avg: {flavorAvg} ★ ({flavorStats.count}{' '}
                {flavorStats.count === 1 ? 'scoop' : 'scoops'})
              </p>
            )}

            {item.photo_url && (
              <img
                src={item.photo_url}
                alt={scoopTitle}
                onClick={handleOpenPhoto}
                title="Click to view full photo"
                className="w-full max-h-80 object-cover rounded-2xl cursor-zoom-in"
              />
            )}

            {item.comment && <p className="text-sm text-gray-700">{item.comment}</p>}

            {Array.isArray(item.tasting_notes) && item.tasting_notes.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {item.tasting_notes.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-900"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {earnedBadges.length > 0 && (
              <div className="rounded-2xl bg-gradient-to-r from-pink-100/90 via-rose-50 to-pink-100/75 border border-pink-300/90 border-l-4 border-l-[#3b2016] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#5c3626] flex items-center gap-1">
                    <Award className="w-3.5 h-3.5 text-[#3b2016]" />
                    <span>
                      {earnedBadges.length > 1 ? 'Badges Unlocked' : 'Badge Unlocked'}
                    </span>
                  </p>
                  {earnedBadges.length > 6 && (
                    <button
                      type="button"
                      onClick={() => setShowAllExpandedBadges((prev) => !prev)}
                      className="text-[10px] font-extrabold text-[#3b2016] hover:underline"
                    >
                      {showAllExpandedBadges ? 'Compact' : `Show all (${earnedBadges.length})`}
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {expandedBadgesToShow.map((badge) => {
                    const tierLabel = getBadgeTierLabel(badge)
                    const badgeKey = badge.key || badge.id
                    const isOpen = badgeKey === expandedBadgeKey
                    return (
                      <button
                        key={badgeKey}
                        type="button"
                        onClick={() => setExpandedBadgeKey(isOpen ? null : badgeKey)}
                        aria-expanded={isOpen}
                        title="View badge details"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white hover:bg-pink-50 border text-xs font-bold text-[#2c1810] transition ${
                          isOpen ? 'border-[#3b2016]' : 'border-pink-200'
                        }`}
                      >
                        <span aria-hidden="true">{badge.emoji || '🏅'}</span>
                        <span>{badge.name}</span>
                        {tierLabel && (
                          <span className="px-1.5 py-0.5 rounded-full bg-pink-50 border border-pink-200 text-[10px] font-extrabold text-[#5c3626]">
                            {tierLabel}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
                {openExpandedBadge && (
                  <div className="rounded-lg bg-white/85 border border-pink-200/80 px-2.5 py-1.5 text-[11px] text-[#3b2016] flex items-start gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#5c3626]" />
                    <span>
                      {earnedBadges.length > 1 && (
                        <span className="font-bold">{openExpandedBadge.name}: </span>
                      )}
                      {getBadgeDetailCopy(openExpandedBadge)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {renderActionBar()}

            <div className="pt-2 space-y-2 border-t border-gray-100">
              {comments.length === 0 ? (
                <p className="text-xs text-gray-400">No comments yet. Add the first note below.</p>
              ) : (
                <ul className="space-y-1.5">
                  {comments.map((c) => (
                    <li key={c.id} className="text-xs bg-gray-50 rounded-xl px-3 py-2">
                      <button
                        type="button"
                        onClick={() => {
                          closeExpandedCard()
                          onSelectUser && onSelectUser(c.user_id)
                        }}
                        className="font-bold text-gray-800 hover:text-pink-600 hover:underline"
                      >
                        @{c.profiles?.username || 'scooper'}
                      </button>
                      <span className="font-bold text-gray-800">: </span>
                      <span className="text-gray-700">{c.body}</span>
                    </li>
                  ))}
                </ul>
              )}

              <form onSubmit={handleAddComment} className="flex gap-1.5">
                <input
                  type="text"
                  placeholder="Write a comment..."
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  className="flex-1 px-3 py-1.5 rounded-xl border border-gray-200 text-xs focus:outline-none focus:ring-2 focus:ring-pink-400"
                />
                <button
                  type="submit"
                  disabled={postingComment || !commentText.trim()}
                  className="px-3 py-1.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-xs font-semibold disabled:opacity-40 flex items-center gap-1"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Photo Lightbox Modal */}
      {showPhotoLightbox && item.photo_url && (
        <div
          onClick={() => setShowPhotoLightbox(false)}
          className="fixed inset-0 z-[60] bg-black/90 flex flex-col items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setShowPhotoLightbox(false)}
            aria-label="Close photo"
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition"
          >
            <X className="w-5 h-5" />
          </button>

          <img
            src={item.photo_url}
            alt={scoopTitle}
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[82vh] object-contain rounded-2xl shadow-2xl"
          />

          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-3 text-center text-white/90 text-xs space-y-0.5"
          >
            <p className="font-bold">
              {scoopTitle} • {item.profiles?.display_name || `@${item.profiles?.username || 'scooper'}`}
            </p>
            {(makerName || scoopDateLabel) && (
              <p className="text-white/65 text-[11px]">
                {[makerName, scoopDateLabel].filter(Boolean).join(' • ')}
              </p>
            )}
          </div>
        </div>
      )}

      {showReactionsModal && (
        <ScoopReactionsModal
          checkInId={item.id}
          scoopTitle={scoopTitle}
          onClose={() => setShowReactionsModal(false)}
          onSelectUser={onSelectUser}
        />
      )}
    </>
  )
}