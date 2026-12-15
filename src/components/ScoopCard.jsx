import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { getCheckInFlavorEntries } from '../lib/flavorBreakdown'
import { formatStoreAddress, isCheckInAtHome, SCOOPD_AT_HOME_LABEL } from './LogScoopModal'
import ScoopReactionsModal from './ScoopReactionsModal'
import { MessageCircle, Send, Pencil, Trash2, Home } from 'lucide-react'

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

export default function ScoopCard({
  item,
  flavorStats,
  currentUserId,
  onUpdated,
  onEdit,
  onSelectUser,
  onSelectParlorDetail,
}) {
  const [showComments, setShowComments] = useState(false)
  const [showReactionsModal, setShowReactionsModal] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [postingComment, setPostingComment] = useState(false)
  const [reacting, setReacting] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const cardPressTimerRef = useRef(null)
  const cardPressTriggeredRef = useRef(false)
  const scoopBtnPressTimerRef = useRef(null)
  const scoopBtnPressTriggeredRef = useRef(false)

  useEffect(() => {
    return () => {
      if (cardPressTimerRef.current) clearTimeout(cardPressTimerRef.current)
      if (scoopBtnPressTimerRef.current) clearTimeout(scoopBtnPressTimerRef.current)
    }
  }, [])

  const reactions = Array.isArray(item.reactions) ? item.reactions : []
  const comments = Array.isArray(item.comments) ? item.comments : []
  const hasScooped = reactions.some((r) => r.user_id === currentUserId)
  const isOwner = item.user_id === currentUserId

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

  function clearCardPressTimer() {
    if (cardPressTimerRef.current) {
      clearTimeout(cardPressTimerRef.current)
      cardPressTimerRef.current = null
    }
  }

  function handleCardPointerDown(e) {
    if (e.target.closest('button, a, input, textarea, select, form')) return
    cardPressTriggeredRef.current = false
    clearCardPressTimer()
    cardPressTimerRef.current = setTimeout(() => {
      cardPressTriggeredRef.current = true
      setShowReactionsModal(true)
    }, 450)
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
    if (cardPressTriggeredRef.current) {
      cardPressTriggeredRef.current = false
      return
    }
    if (!onSelectParlorDetail) return
    if (e?.target?.closest('button, a, input, textarea, select, form')) return
    onSelectParlorDetail(item)
  }

  async function handleToggleScoop() {
    if (reacting) return
    setReacting(true)
    try {
      if (hasScooped) {
        await supabase
          .from('reactions')
          .delete()
          .eq('checkin_id', item.id)
          .eq('user_id', currentUserId)
      } else {
        await supabase
          .from('reactions')
          .insert({ checkin_id: item.id, user_id: currentUserId })
      }
      onUpdated()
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
        setConfirmingDelete(false)
        onUpdated()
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
        onUpdated()
      }
    } finally {
      setPostingComment(false)
    }
  }

  return (
    <>
      <article
        onPointerDown={handleCardPointerDown}
        onPointerUp={clearCardPressTimer}
        onPointerLeave={clearCardPressTimer}
        onPointerCancel={clearCardPressTimer}
        onClick={handleOpenParlor}
        className={`bg-white rounded-2xl border border-pink-100 p-4 shadow-xs space-y-2.5 select-none sm:select-auto ${
          onSelectParlorDetail ? 'cursor-pointer hover:border-pink-200 transition' : ''
        }`}
      >
        <div className="space-y-2">
          {/* Top bar: user line on left, action/rating pills on right */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="min-w-0">
              <p className="text-xs text-gray-500">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelectUser && onSelectUser(item.user_id)
                  }}
                  className="font-bold text-gray-800 hover:text-pink-600 hover:underline focus:outline-none"
                >
                  @{item.profiles?.username || 'scooper'}
                </button>{' '}
                {isIndividualBreakdown ? (
                  <>
                    logged <strong className="text-gray-900">{flavorEntries.length} flavors</strong>
                  </>
                ) : (
                  <>
                    logged{' '}
                    <strong className="text-gray-900">
                      {item.flavors?.name || flavorEntries[0]?.name}
                    </strong>
                  </>
                )}
              </p>
              {scoopDateLabel && (
                <p className="text-[11px] text-gray-400 mt-0.5">{scoopDateLabel}</p>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0 ml-auto">
              {isOwner && !confirmingDelete && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onEdit(item)
                    }}
                    title="Edit review"
                    className="px-2 py-1 rounded-lg border border-gray-200 text-[11px] font-semibold text-gray-600 hover:bg-gray-50 flex items-center gap-1"
                  >
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setConfirmingDelete(true)
                    }}
                    title="Delete log"
                    className="px-2 py-1 rounded-lg border border-red-100 text-[11px] font-semibold text-red-600 hover:bg-red-50 flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" /> Delete
                  </button>
                </>
              )}
              {isOwner && confirmingDelete && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleDeleteLog()
                    }}
                    disabled={deleting}
                    className="px-2 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold disabled:opacity-50"
                  >
                    {deleting ? 'Deleting...' : 'Confirm'}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setConfirmingDelete(false)
                    }}
                    disabled={deleting}
                    className="px-2 py-1 rounded-lg border border-gray-200 text-[11px] font-semibold text-gray-600 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                </div>
              )}
              <span className="px-2.5 py-1 rounded-xl bg-pink-50 text-pink-600 font-extrabold text-xs">
                {isIndividualBreakdown ? `Avg ${displayedCheckInRating}` : displayedCheckInRating} / 5.0 🍦
              </span>
            </div>
          </div>

          {/* Full-width flavor pills & maker/home location */}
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

          <div className="text-xs font-medium leading-relaxed flex items-center gap-1.5 flex-wrap">
            {makerName && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onSelectParlorDetail && onSelectParlorDetail(item)
                }}
                className="text-pink-600 hover:underline text-left font-semibold"
                title="View brand/parlor details and flavors"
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
              <span className="text-pink-600">• {formattedAddress}</span>
            ) : null}
          </div>

          {flavorAvg && (
            <p className="text-[11px] text-amber-800 font-semibold">
              Flavor avg: {flavorAvg} ★ ({flavorStats.count}{' '}
              {flavorStats.count === 1 ? 'scoop' : 'scoops'})
            </p>
          )}
        </div>

        {item.photo_url && (
          <img
            src={item.photo_url}
            alt={scoopTitle}
            className="w-full h-52 object-cover rounded-xl"
          />
        )}

        {item.comment && <p className="text-sm text-gray-700">{item.comment}</p>}

        {Array.isArray(item.tasting_notes) && item.tasting_notes.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-0.5">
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

        <div className="flex items-center gap-2 pt-2 border-t border-gray-100">
          {/* Split Scoop! button: tap left to toggle Scoop!, tap count or long-press anywhere on pill to see who Scoop'd */}
          <div
            onPointerDown={handleScoopBtnPointerDown}
            onPointerUp={clearScoopBtnPressTimer}
            onPointerLeave={clearScoopBtnPressTimer}
            onPointerCancel={clearScoopBtnPressTimer}
            onContextMenu={(e) => {
              e.preventDefault()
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
        </div>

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