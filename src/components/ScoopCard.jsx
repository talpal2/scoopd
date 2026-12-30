import { memo, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getCheckInStyles, getFlavorSummary, getStyleLabel } from '../lib/flavorBreakdown'
import { formatStoreAddress, isCheckInAtHome, SCOOPD_AT_HOME_LABEL } from '../lib/checkInPlace'
import { FlavorList, RatingPill } from './FlavorDisplay'
import VesselPicture from './VesselPicture'
import ScoopReactionButton from './ScoopReactionButton'
import ScoopReactionsModal from './ScoopReactionsModal'
import { ScoopBookmark } from './WantToScoopBookmark'
import { getCheckInTags } from '../lib/checkinTags'
import { removeUnusedPhoto } from '../lib/imageUtils'
import {
  MessageCircle,
  Send,
  Pencil,
  Trash2,
  MoreHorizontal,
  X,
  ChevronDown,
  MapPin,
  Sparkles,
} from 'lucide-react'
import { leaveSmoothly } from '../lib/leaveSmoothly'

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

function ScoopCard({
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
  const [showAllExpandedBadges, setShowAllExpandedBadges] = useState(false)
  const [showBadgeDetails, setShowBadgeDetails] = useState(false) // On the Feed card itself
  const [expandedBadgeKey, setExpandedBadgeKey] = useState(null) // Badge whose details are open in the pop-out
  const [commentText, setCommentText] = useState('')
  const [postingComment, setPostingComment] = useState(false)
  const [reacting, setReacting] = useState(false)
  const [menuLocation, setMenuLocation] = useState(null) // null | 'card' | 'modal'
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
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

  const flavorAvg =
    flavorStats && flavorStats.count > 0 ? flavorStats.avg : null

  const {
    flavors,
    ratedSeparately,
    isCombo,
    rating: overallRating,
    title: scoopTitle,
  } = getFlavorSummary(item)
  const atHome = isCheckInAtHome(item)
  const homeLabel = atHome ? item.location_label || SCOOPD_AT_HOME_LABEL : ''
  const formattedAddress = atHome ? '' : formatStoreAddress(item)
  const makerName = item.flavors?.makers?.name || ''
  const cityName = atHome ? '' : item.flavors?.makers?.city || ''
  const scoopDateLabel = formatScoopDate(item.created_at)
  const authorName =
    item.profiles?.display_name || `@${item.profiles?.username || 'scooper'}`
  const hasVariousStyles = getCheckInStyles(item).length > 1
  const detailsBesidesStyle = [
    item.vessel,
    ...(Array.isArray(item.tasting_notes) ? item.tasting_notes : []),
  ]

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
        void removeUnusedPhoto(item.photo_url)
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

  function renderPersonButton(id, name, inPopout) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          if (inPopout) closeExpandedCard()
          onSelectUser?.(id)
        }}
        className="font-semibold text-ink hover:underline"
      >
        {name}
      </button>
    )
  }

  function renderHeader({ inPopout = false } = {}) {
    const place = inPopout ? [makerName] : [makerName, cityName]
    const placeLabel = place.filter(Boolean).join(', ')

    return (
      <div className="flex items-start gap-3">
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          onClick={(e) => {
            e.stopPropagation()
            if (inPopout) closeExpandedCard()
            onSelectUser?.(item.user_id)
          }}
          className="shrink-0"
        >
          {item.profiles?.avatar_url ? (
            <img
              src={item.profiles.avatar_url}
              alt=""
              loading="lazy"
              decoding="async"
              className="h-10 w-10 rounded-full bg-pink-100 object-cover"
            />
          ) : (
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-pink-100 text-base font-bold text-pink-800">
              {authorName.replace('@', '').charAt(0).toUpperCase()}
            </span>
          )}
        </button>

        <div className="min-w-0 flex-1 text-sm leading-snug text-muted">
          <p className="text-[15px] break-words">
            {renderPersonButton(item.user_id, authorName, inPopout)}
            {taggedUsers.map((user, idx) => (
              <span key={user.id}>
                {idx === 0 ? ' with ' : idx === taggedUsers.length - 1 ? ' and ' : ', '}
                {renderPersonButton(user.id, user.display_name || `@${user.username}`, inPopout)}
              </span>
            ))}
          </p>
          {placeLabel &&
            (onSelectParlorDetail ? (
              <button
                type="button"
                onClick={handleOpenParlor}
                title="View shop map, stats, and flavors"
                className="text-left break-words hover:underline"
              >
                {placeLabel}
              </button>
            ) : (
              <p className="break-words">{placeLabel}</p>
            ))}
          {homeLabel && <p>{homeLabel}</p>}
          {inPopout && formattedAddress && <p className="break-words">{formattedAddress}</p>}
        </div>

        {renderOverflowMenu(inPopout ? 'modal' : 'card')}
        {inPopout && (
          <button
            type="button"
            onClick={closeExpandedCard}
            aria-label="Close expanded card"
            className="-mr-2 -mt-1.5 rounded-full p-2 text-muted transition hover:bg-cream hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        )}
      </div>
    )
  }

  // The flavors, then the photo with the score on it, or a drawing of the vessel when there's no photo
  function renderScoop({ inPopout = false } = {}) {
    const flavorList = (
      <FlavorList
        flavors={flavors}
        ratedSeparately={ratedSeparately}
        showAll={inPopout}
        showStyles={inPopout && hasVariousStyles}
      />
    )

    if (!item.photo_url) {
      return (
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1 space-y-2.5">
            {flavorList}
            <RatingPill rating={overallRating} isAverage={ratedSeparately} />
          </div>
          <VesselPicture vessel={item.vessel} flavors={flavors} className="w-[53px]" />
        </div>
      )
    }

    return (
      <>
        {flavorList}
        <div className="relative">
          <img
            src={item.photo_url}
            alt={scoopTitle}
            loading="lazy"
            decoding="async"
            onClick={handleOpenPhoto}
            title="Click to view full photo"
            className={`w-full cursor-zoom-in rounded-2xl bg-blush object-cover ${
              inPopout ? 'max-h-80' : 'h-56'
            }`}
          />
          <RatingPill
            rating={overallRating}
            isAverage={ratedSeparately}
            className="pointer-events-none absolute bottom-3 left-3 bg-white"
          />
        </div>
      </>
    )
  }

  function renderNotes({ inPopout = false } = {}) {
    // The pop-out lists each flavor's own style, so it doesn't need "Various Styles"
    const style = inPopout && hasVariousStyles ? '' : getStyleLabel(item)
    // A milkshake's style and vessel are the same word, so each word shows once
    const details = [
      ...new Set([isCombo && 'Combo', style, ...detailsBesidesStyle].filter(Boolean)),
    ]

    return (
      <>
        {item.comment && (
          <p className="text-[15px] leading-snug text-ink break-words">{item.comment}</p>
        )}
        {details.length > 0 && (
          <p className="text-[13px] leading-snug text-muted">{details.join(' · ')}</p>
        )}
        {flavorAvg && (
          <p className="text-[13px] text-muted">
            Flavor average {flavorAvg} ({flavorStats.count}{' '}
            {flavorStats.count === 1 ? 'scoop' : 'scoops'})
          </p>
        )}
      </>
    )
  }

  function renderActionBar({ inPopout = false } = {}) {
    return (
      <div className="flex items-center gap-1.5">
        <ScoopReactionButton
          count={reactions.length}
          hasScooped={hasScooped}
          disabled={reacting}
          onToggle={handleToggleScoop}
          onShowPeople={() => setShowReactionsModal(true)}
        />
        {inPopout ? (
          <span className="flex h-10 items-center gap-1.5 px-3 text-[15px] font-semibold text-muted">
            <MessageCircle className="h-5 w-5" />
            {comments.length > 0 && comments.length}
          </span>
        ) : (
          <button
            type="button"
            aria-label={`Comments (${comments.length})`}
            aria-expanded={showComments}
            onClick={(e) => {
              e.stopPropagation()
              setShowComments(!showComments)
            }}
            className="flex h-10 items-center gap-1.5 rounded-full px-3 text-[15px] font-semibold text-muted transition hover:bg-cream hover:text-ink"
          >
            <MessageCircle className="h-5 w-5" />
            {comments.length > 0 && comments.length}
          </button>
        )}
        <ScoopBookmark item={item} currentUserId={currentUserId} />
        {scoopDateLabel && (
          <span className="ml-auto whitespace-nowrap text-[13px] text-muted">{scoopDateLabel}</span>
        )}
      </div>
    )
  }

  function renderComments({ inPopout = false } = {}) {
    return (
      <div onClick={(e) => e.stopPropagation()} className="space-y-2.5 border-t border-line pt-3">
        {comments.length === 0 ? (
          <p className="text-sm text-muted">No comments yet. Add the first note below.</p>
        ) : (
          <ul className="space-y-2">
            {comments.map((c) => (
              <li key={c.id} className="text-sm leading-snug text-ink break-words">
                {renderPersonButton(c.user_id, `@${c.profiles?.username || 'scooper'}`, inPopout)}{' '}
                {c.body}
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleAddComment} className="flex gap-2">
          <input
            type="text"
            aria-label="Write a comment"
            placeholder="Write a comment..."
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            className="h-10 min-w-0 flex-1 rounded-full bg-cream px-4 text-base text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-pink-400"
          />
          <button
            type="submit"
            aria-label="Send comment"
            disabled={postingComment || !commentText.trim()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pink-600 text-white transition hover:bg-pink-700 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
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
          className="-mr-2 -mt-1.5 rounded-full p-2 text-muted transition hover:bg-cream hover:text-ink"
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>

        {isOpen && (
          <div ref={leaveSmoothly} className="menu-pop absolute right-0 mt-1 w-40 rounded-2xl bg-white shadow-lg ring-1 ring-black/5 py-1 z-30 text-sm">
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
          className="cursor-pointer space-y-3 rounded-[20px] bg-white p-4 shadow-xs"
        >
          {renderHeader()}
          {renderScoop()}
          {renderNotes()}

          {earnedBadges.length > 0 && (
            <button
              type="button"
              onClick={() => setShowBadgeDetails((prev) => !prev)}
              aria-expanded={showBadgeDetails}
              title="View badge details"
              className="flex max-w-full items-center gap-2 text-left text-sm text-muted"
            >
              <span aria-hidden="true" className="flex shrink-0">
                {earnedBadges.slice(0, 4).map((badge, idx) => (
                  <span
                    key={badge.key || badge.id}
                    className={`flex h-7 w-7 items-center justify-center rounded-full bg-amber-100 text-sm ring-2 ring-white ${
                      idx > 0 ? '-ml-2' : ''
                    }`}
                  >
                    {badge.emoji || '🏅'}
                  </span>
                ))}
              </span>
              <span className="min-w-0 truncate">
                Earned{' '}
                <span className="font-semibold text-ink">
                  {earnedBadges.length === 1
                    ? earnedBadges[0].name
                    : `${earnedBadges.length} badges`}
                </span>
              </span>
              <ChevronDown
                aria-hidden="true"
                className={`h-4 w-4 shrink-0 transition-transform ${
                  showBadgeDetails ? 'rotate-180' : ''
                }`}
              />
            </button>
          )}
          {earnedBadges.length > 0 && showBadgeDetails && (
            <ul className="space-y-2.5 rounded-xl bg-amber-50 px-3 py-2.5 text-sm leading-snug text-ink">
              {earnedBadges.map((badge) => (
                <li key={badge.key || badge.id} className="flex items-start gap-2">
                  <span aria-hidden="true">{badge.emoji || '🏅'}</span>
                  <span className="min-w-0">
                    <span className="block font-semibold">{badge.name}</span>
                    <span className="block text-muted">{badge.description || badge.category}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {renderActionBar()}
          {showComments && renderComments()}
        </article>
      )}

      {/* Popped-out Expanded Scoop Card */}
      {showExpandedCard && (
        <div
          onClick={closeExpandedCard}
          ref={leaveSmoothly}
          // On its own, it can open on top of a shop's page, which is at 1200
          className={`dialog-backdrop fixed inset-0 bg-black/55 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto ${
            popoutOnly ? 'z-[1250]' : 'z-50'
          }`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-3xl shadow-2xl p-5 space-y-3.5 max-h-[90vh] overflow-y-auto"
          >
            {renderHeader({ inPopout: true })}

            {onSelectParlorDetail && (makerName || formattedAddress) && (
              <button
                type="button"
                onClick={handleOpenParlor}
                className="inline-flex items-center gap-1.5 rounded-full bg-blush px-3 py-1.5 text-sm font-semibold text-berry transition hover:bg-pink-100"
              >
                <MapPin className="h-4 w-4" />
                Map & Stats
              </button>
            )}

            {renderScoop({ inPopout: true })}
            {renderNotes({ inPopout: true })}

            {earnedBadges.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-ink">
                    {earnedBadges.length > 1 ? 'Badges earned' : 'Badge earned'}
                  </p>
                  {earnedBadges.length > 6 && (
                    <button
                      type="button"
                      onClick={() => setShowAllExpandedBadges((prev) => !prev)}
                      className="text-sm font-semibold text-berry hover:underline"
                    >
                      {showAllExpandedBadges ? 'Show fewer' : `Show all (${earnedBadges.length})`}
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
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold text-ink transition ${
                          isOpen ? 'bg-amber-200' : 'bg-amber-100 hover:bg-amber-200'
                        }`}
                      >
                        <span aria-hidden="true">{badge.emoji || '🏅'}</span>
                        <span>{badge.name}</span>
                        {tierLabel && <span className="font-normal text-muted">{tierLabel}</span>}
                      </button>
                    )
                  })}
                </div>
                {openExpandedBadge && (
                  <div className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-ink">
                    <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <span>
                      {earnedBadges.length > 1 && (
                        <span className="font-semibold">{openExpandedBadge.name}: </span>
                      )}
                      {getBadgeDetailCopy(openExpandedBadge)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {renderActionBar({ inPopout: true })}
            {renderComments({ inPopout: true })}
          </div>
        </div>
      )}

      {/* Photo Lightbox Modal */}
      {showPhotoLightbox && item.photo_url && (
        <div
          onClick={() => setShowPhotoLightbox(false)}
          ref={leaveSmoothly}
          className={`dialog-backdrop fixed inset-0 bg-black/90 flex flex-col items-center justify-center p-4 ${
            popoutOnly ? 'z-[1260]' : 'z-[60]'
          }`}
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
              {scoopTitle} • {authorName}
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

// Skips redrawing every card in the Feed when something else on the screen changes
export default memo(ScoopCard)
