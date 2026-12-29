import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { MessageCircle, Send } from 'lucide-react'
import ScoopReactionButton from './ScoopReactionButton'
import { ScoopBookmark } from './WantToScoopBookmark'

export default function PastScoopSocialRow({
  item,
  summaryTitle,
  currentUserId,
  onSelectUser,
  onOpenReactions,
  onMutated,
}) {
  const [showComments, setShowComments] = useState(false)
  const [commentText, setCommentText] = useState('')
  const [postingComment, setPostingComment] = useState(false)
  const [reacting, setReacting] = useState(false)

  // Shows your tap right away, then what the database says
  const [reactions, setReactions] = useState(item.reactions || [])
  useEffect(() => {
    setReactions(item.reactions || [])
  }, [item.reactions])

  const comments = Array.isArray(item.comments) ? item.comments : []
  const hasScooped = Boolean(currentUserId) && reactions.some((r) => r.user_id === currentUserId)

  async function handleToggleScoop() {
    if (!currentUserId || reacting) return
    setReacting(true)
    const previousReactions = reactions
    setReactions(
      hasScooped
        ? reactions.filter((r) => r.user_id !== currentUserId)
        : [...reactions, { id: 'just-tapped', user_id: currentUserId }]
    )
    try {
      const { error } = hasScooped
        ? await supabase
            .from('reactions')
            .delete()
            .eq('checkin_id', item.id)
            .eq('user_id', currentUserId)
        : await supabase
            .from('reactions')
            .insert({ checkin_id: item.id, user_id: currentUserId })
      if (error) {
        setReactions(previousReactions)
        return
      }
      if (onMutated) onMutated()
    } catch {
      setReactions(previousReactions)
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
      <div className="flex items-center gap-1.5">
        <ScoopReactionButton
          count={reactions.length}
          hasScooped={hasScooped}
          disabled={reacting || !currentUserId}
          onToggle={handleToggleScoop}
          onShowPeople={() => onOpenReactions(item.id, summaryTitle)}
        />
        <button
          type="button"
          aria-label={`Comments (${comments.length})`}
          aria-expanded={showComments}
          onClick={() => setShowComments((prev) => !prev)}
          className="flex h-10 items-center gap-1.5 rounded-full px-3 text-[15px] font-semibold text-muted transition hover:bg-cream hover:text-ink"
        >
          <MessageCircle className="h-5 w-5" />
          {comments.length > 0 && comments.length}
        </button>
        <ScoopBookmark item={item} currentUserId={currentUserId} />
      </div>

      {showComments && (
        <div onClick={(e) => e.stopPropagation()} className="space-y-2.5 border-t border-line pt-3">
          {comments.length === 0 ? (
            <p className="text-sm text-muted">No comments yet.</p>
          ) : (
            <ul className="space-y-2">
              {comments.map((c) => (
                <li key={c.id} className="text-sm leading-snug text-ink break-words">
                  <button
                    type="button"
                    onClick={() => onSelectUser && onSelectUser(c.user_id)}
                    className="font-semibold hover:underline"
                  >
                    @{c.profiles?.username || 'scooper'}
                  </button>{' '}
                  {c.body}
                </li>
              ))}
            </ul>
          )}

          {currentUserId && (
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
          )}
        </div>
      )}
    </div>
  )
}
