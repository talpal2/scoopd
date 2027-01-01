import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { MessageCircle } from 'lucide-react'
import ScoopReactionButton from './ScoopReactionButton'
import ScoopComments from './ScoopComments'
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
        <ScoopComments
          checkInId={item.id}
          comments={comments}
          currentUserId={currentUserId}
          emptyText="No comments yet."
          onSelectUser={onSelectUser}
          onPosted={onMutated}
          onReacted={onMutated}
        />
      )}
    </div>
  )
}
