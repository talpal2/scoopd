import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Send } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { loadMutualFollowers } from '../lib/checkinTags'
import MemberMenu from './MemberMenu'
import MentionTextBox, { TaggedWords } from './MentionTextBox'
import ScoopReactionButton from './ScoopReactionButton'
import ScoopReactionsModal from './ScoopReactionsModal'

/** The comments on a scoop, with tagged people as links, a Scoop! for each, and the box to add one. */
export default function ScoopComments({
  checkInId,
  comments,
  currentUserId,
  emptyText,
  onSelectUser,
  onPosted,
  onReacted,
}) {
  const [reactionsTarget, setReactionsTarget] = useState(null) // The comment whose Scoops are listed

  return (
    <div onClick={(e) => e.stopPropagation()} className="space-y-2.5 border-t border-line pt-3">
      {comments.length === 0 ? (
        <p className="text-sm text-muted">{emptyText}</p>
      ) : (
        <ul className="space-y-3">
          {comments.map((c) => (
            <li key={c.id} className="flex items-start gap-1 text-sm leading-snug text-ink">
              <div className="min-w-0 flex-1 break-words">
                <button
                  type="button"
                  onClick={() => onSelectUser?.(c.user_id)}
                  className="font-semibold text-ink hover:underline"
                >
                  @{c.profiles?.username || 'scooper'}
                </button>{' '}
                <TaggedWords text={c.body} tags={c.comment_tags} onSelectUser={onSelectUser} />
              </div>
              <CommentScoop
                comment={c}
                currentUserId={currentUserId}
                onReacted={onReacted}
                onShowPeople={() => setReactionsTarget(c)}
              />
              {currentUserId && c.user_id !== currentUserId ? (
                <MemberMenu
                  member={{ id: c.user_id, username: c.profiles?.username }}
                  commentId={c.id}
                  label="Comment options"
                  opensUp
                  className="-my-2 -mr-2"
                />
              ) : (
                // As wide as the dots, so every Scoop! lines up
                <span className="w-7 shrink-0" />
              )}
            </li>
          ))}
        </ul>
      )}

      {currentUserId && (
        <CommentBox checkInId={checkInId} currentUserId={currentUserId} onPosted={onPosted} />
      )}

      {/* Outside the page's own markup, because it can open from the popped-out card */}
      {reactionsTarget &&
        createPortal(
          <ScoopReactionsModal
            commentId={reactionsTarget.id}
            scoopTitle={`@${reactionsTarget.profiles?.username || 'scooper'}: ${reactionsTarget.body}`}
            onClose={() => setReactionsTarget(null)}
            onSelectUser={onSelectUser}
          />,
          document.body
        )}
    </div>
  )
}

function CommentScoop({ comment, currentUserId, onReacted, onShowPeople }) {
  const [reacting, setReacting] = useState(false)

  // Shows your tap right away, then what the database says
  const [reactions, setReactions] = useState(comment.comment_reactions || [])
  useEffect(() => {
    setReactions(comment.comment_reactions || [])
  }, [comment.comment_reactions])

  const hasScooped = Boolean(currentUserId) && reactions.some((r) => r.user_id === currentUserId)

  async function handleToggle() {
    if (!currentUserId || reacting) return
    setReacting(true)
    const previousReactions = reactions
    setReactions(
      hasScooped
        ? reactions.filter((r) => r.user_id !== currentUserId)
        : [...reactions, { user_id: currentUserId }]
    )
    try {
      const { error } = hasScooped
        ? await supabase
            .from('comment_reactions')
            .delete()
            .eq('comment_id', comment.id)
            .eq('user_id', currentUserId)
        : await supabase
            .from('comment_reactions')
            .insert({ comment_id: comment.id, user_id: currentUserId })
      if (error) {
        setReactions(previousReactions)
        return
      }
      onReacted?.()
    } catch {
      setReactions(previousReactions)
    } finally {
      setReacting(false)
    }
  }

  return (
    <ScoopReactionButton
      small
      count={reactions.length}
      hasScooped={hasScooped}
      disabled={reacting || !currentUserId}
      onToggle={handleToggle}
      onShowPeople={onShowPeople}
      // Room for a number, so the scoopers line up with and without one
      className="-my-1.5 min-w-13"
    />
  )
}

function CommentBox({ checkInId, currentUserId, onPosted }) {
  const [text, setText] = useState('')
  const [posting, setPosting] = useState(false)
  const [people, setPeople] = useState(null) // Who can be tagged. Null until loaded
  const peopleAskedRef = useRef(false)

  async function loadPeople() {
    if (peopleAskedRef.current) return
    peopleAskedRef.current = true
    try {
      setPeople(await loadMutualFollowers(currentUserId))
    } catch {
      // Tried again the next time the box is tapped or typed in
      peopleAskedRef.current = false
    }
  }

  async function postComment() {
    const body = text.trim()
    if (!body || posting) return
    setPosting(true)
    try {
      const { error } = await supabase
        .from('comments')
        .insert({ checkin_id: checkInId, user_id: currentUserId, body })
      if (!error) {
        setText('')
        onPosted?.()
      }
    } finally {
      setPosting(false)
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void postComment()
      }}
      className="relative flex items-end gap-2"
    >
      <MentionTextBox
        value={text}
        onChange={setText}
        people={people}
        onNeedPeople={loadPeople}
        onSend={postComment}
        label="Write a comment"
        placeholder="Comment, or @ to tag a friend"
        boxClassName="rounded-[20px]"
        textClassName="min-h-10 py-2"
      />
      <button
        type="submit"
        aria-label="Send comment"
        disabled={posting || !text.trim()}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-pink-600 text-white transition hover:bg-pink-700 disabled:opacity-40"
      >
        <Send className="h-4 w-4" />
      </button>
    </form>
  )
}
