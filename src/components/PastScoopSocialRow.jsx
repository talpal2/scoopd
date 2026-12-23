import { useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { MessageCircle, Send } from 'lucide-react'

export default function PastScoopSocialRow({
  item,
  summaryTitle,
  currentUserId,
  onSelectUser,
  onOpenReactions,
  onMutated,
  trailing = null, // Shown at the right end of the buttons row
}) {
  const [showComments, setShowComments] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [postingComment, setPostingComment] = useState(false)
  const [reacting, setReacting] = useState(false)

  const pressTimerRef = useRef(null)
  const pressTriggeredRef = useRef(false)

  useEffect(() => {
    return () => {
      if (pressTimerRef.current) clearTimeout(pressTimerRef.current)
    }
  }, [])

  const reactions = Array.isArray(item.reactions) ? item.reactions : []
  const comments = Array.isArray(item.comments) ? item.comments : []
  const hasScooped = Boolean(currentUserId) && reactions.some((r) => r.user_id === currentUserId)

  function clearPressTimer() {
    if (pressTimerRef.current) {
      clearTimeout(pressTimerRef.current)
      pressTimerRef.current = null
    }
  }

  function handlePillPointerDown(e) {
    e.stopPropagation()
    pressTriggeredRef.current = false
    clearPressTimer()
    pressTimerRef.current = setTimeout(() => {
      pressTriggeredRef.current = true
      onOpenReactions(item.id, summaryTitle)
    }, 450)
  }

  async function handleToggleScoop() {
    if (!currentUserId || reacting) return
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
      if (onMutated) onMutated()
    } finally {
      setReacting(false)
    }
  }

  async function handleAddComment(e) {
    e.preventDefault()
    const body = commentText.trim()
    if (!body || !currentUserId || postingComment) return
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
        if (onMutated) onMutated()
      }
    } finally {
      setPostingComment(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <div
          onPointerDown={handlePillPointerDown}
          onPointerUp={clearPressTimer}
          onPointerLeave={clearPressTimer}
          onPointerCancel={clearPressTimer}
          onContextMenu={(e) => {
            e.preventDefault()
            onOpenReactions(item.id, summaryTitle)
          }}
          className={`inline-flex shrink-0 items-center rounded-full text-[11px] font-bold border transition overflow-hidden select-none ${
            hasScooped
              ? 'bg-pink-500 text-white border-pink-500'
              : 'bg-pink-50/70 text-pink-700 border-pink-200'
          }`}
        >
          <button
            type="button"
            disabled={reacting || !currentUserId}
            onClick={() => {
              if (pressTriggeredRef.current) {
                pressTriggeredRef.current = false
                return
              }
              handleToggleScoop()
            }}
            className={`px-2.5 py-1 transition disabled:opacity-50 ${
              hasScooped ? 'hover:bg-pink-600' : 'hover:bg-pink-100'
            }`}
          >
            Scoop! 🍦
          </button>

          <button
            type="button"
            onClick={() => {
              if (pressTriggeredRef.current) {
                pressTriggeredRef.current = false
                return
              }
              onOpenReactions(item.id, summaryTitle)
            }}
            title="See who clicked Scoop!"
            className={`pr-2.5 pl-1.5 py-1 border-l transition ${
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
          onClick={() => setShowComments((prev) => !prev)}
          className="shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 flex items-center gap-1"
        >
          <MessageCircle className="w-3 h-3" />
          <span>{comments.length}</span>
        </button>

        {trailing && <div className="ml-auto min-w-0">{trailing}</div>}
      </div>

      {showComments && (
        <div className="space-y-1.5 pt-1">
          {comments.length === 0 ? (
            <p className="text-[11px] text-gray-400">No comments yet.</p>
          ) : (
            <ul className="space-y-1">
              {comments.map((c) => (
                <li
                  key={c.id}
                  className="text-[11px] bg-white rounded-xl px-2.5 py-1.5 border border-gray-100"
                >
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

          {currentUserId && (
            <form onSubmit={handleAddComment} className="flex gap-1.5">
              <input
                type="text"
                placeholder="Write a comment..."
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-xl border border-gray-200 bg-white text-[11px] focus:outline-none focus:ring-2 focus:ring-pink-400"
              />
              <button
                type="submit"
                disabled={postingComment || !commentText.trim()}
                className="px-2.5 py-1.5 rounded-xl bg-pink-500 hover:bg-pink-600 text-white text-[11px] font-semibold disabled:opacity-40 flex items-center gap-1"
              >
                <Send className="w-3 h-3" />
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  )
}