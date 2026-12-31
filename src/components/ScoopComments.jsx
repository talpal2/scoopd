import { useLayoutEffect, useRef, useState } from 'react'
import { Send } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { loadMutualFollowers } from '../lib/checkinTags'
import { findUnfinishedTag, insertTag, matchPeople, splitComment } from '../lib/commentTags'

/** A scoop's comments, with tagged people as links, and the box to add one. */
export default function ScoopComments({
  checkInId,
  comments,
  currentUserId,
  emptyText,
  onSelectUser,
  onPosted,
}) {
  function renderPerson(userId, name) {
    return (
      <button
        type="button"
        onClick={() => onSelectUser?.(userId)}
        className="font-semibold text-ink hover:underline"
      >
        {name}
      </button>
    )
  }

  return (
    <div onClick={(e) => e.stopPropagation()} className="space-y-2.5 border-t border-line pt-3">
      {comments.length === 0 ? (
        <p className="text-sm text-muted">{emptyText}</p>
      ) : (
        <ul className="space-y-2">
          {comments.map((c) => (
            <li key={c.id} className="text-sm leading-snug text-ink break-words">
              {renderPerson(c.user_id, `@${c.profiles?.username || 'scooper'}`)}{' '}
              {splitComment(c.body, c.comment_tags).map((part, idx) =>
                part.userId ? (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSelectUser?.(part.userId)}
                    className="font-semibold text-berry hover:underline"
                  >
                    {part.text}
                  </button>
                ) : (
                  <span key={idx}>{part.text}</span>
                )
              )}
            </li>
          ))}
        </ul>
      )}

      {currentUserId && (
        <CommentBox checkInId={checkInId} currentUserId={currentUserId} onPosted={onPosted} />
      )}
    </div>
  )
}

function CommentBox({ checkInId, currentUserId, onPosted }) {
  const [text, setText] = useState('')
  const [posting, setPosting] = useState(false)
  const [people, setPeople] = useState(null) // Who can be tagged. Null until loaded
  const [tag, setTag] = useState(null) // The @name being typed
  const [highlighted, setHighlighted] = useState(0)
  const inputRef = useRef(null)
  const nextCursorRef = useRef(null)
  const peopleAskedRef = useRef(false)

  // After picking someone, typing goes on right behind their name
  useLayoutEffect(() => {
    if (nextCursorRef.current === null) return
    inputRef.current?.setSelectionRange(nextCursorRef.current, nextCursorRef.current)
    nextCursorRef.current = null
  }, [text])

  const matches = tag && people ? matchPeople(people, tag.query) : []
  // With the whole username typed, Enter sends the comment instead of picking
  const isTyped = matches.some((person) => person.username.toLowerCase() === tag?.query)
  // Pink as soon as the name is someone who will really be tagged
  const parts = splitComment(
    text,
    people?.map((person) => ({ username: person.username, tagged_user_id: person.id }))
  )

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

  function followCursor(input) {
    const next = findUnfinishedTag(input.value, input.selectionStart ?? input.value.length)
    if (next) void loadPeople()
    if (next?.start !== tag?.start || next?.query !== tag?.query) {
      setTag(next)
      setHighlighted(0)
    }
  }

  function pickPerson(person) {
    const next = insertTag(text, tag.start, person.username)
    nextCursorRef.current = next.cursor
    setText(next.text)
    setTag(null)
  }

  function handleKeyDown(e) {
    // Return sends the comment, as it would in a one-line box
    const isSend = e.key === 'Enter' && !e.nativeEvent.isComposing
    if (!tag) {
      if (isSend) {
        e.preventDefault()
        e.currentTarget.form.requestSubmit()
      }
      return
    }
    if (e.key === 'Escape') {
      // Closes only the list, not the scoop
      e.stopPropagation()
      setTag(null)
    } else if (matches.length > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setHighlighted((highlighted + step + matches.length) % matches.length)
    } else if (isSend) {
      e.preventDefault()
      if (matches.length > 0 && !isTyped) pickPerson(matches[highlighted] || matches[0])
      else e.currentTarget.form.requestSubmit()
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    const body = text.trim()
    if (!body || posting) return
    setPosting(true)
    try {
      const { error } = await supabase
        .from('comments')
        .insert({ checkin_id: checkInId, user_id: currentUserId, body })
      if (!error) {
        setText('')
        setTag(null)
        onPosted?.()
      }
    } finally {
      setPosting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="relative flex items-end gap-2">
      {tag && people && (
        <div
          role="listbox"
          aria-label="People to tag"
          // Keeps the keyboard open while picking
          onMouseDown={(e) => e.preventDefault()}
          className="absolute bottom-full left-0 right-0 z-30 mb-1.5 max-h-48 overflow-y-auto rounded-2xl bg-white shadow-lg ring-1 ring-black/5 divide-y divide-line text-[15px]"
        >
          {matches.map((person, idx) => (
            <button
              key={person.id}
              type="button"
              role="option"
              aria-selected={idx === highlighted}
              ref={idx === highlighted ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
              onClick={() => pickPerson(person)}
              className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left font-medium text-ink hover:bg-cream ${
                idx === highlighted ? 'bg-cream' : ''
              }`}
            >
              <span className="truncate">{person.display_name || person.username}</span>
              <span className="shrink-0 text-[13px] text-muted">@{person.username}</span>
            </button>
          ))}
          {matches.length === 0 && (
            <p className="px-4 py-2.5 text-sm text-muted">
              {people.length === 0
                ? 'You can tag people once you follow each other.'
                : 'No match. You can tag people who follow you back.'}
            </p>
          )}
        </div>
      )}
      {/* A text box can only have one color, so its own words are see-through and the
          same words are drawn behind it, with tags in pink. Both must keep the same size,
          weight and spacing, or the cursor drifts away from the words. */}
      <div className="relative min-w-0 flex-1 rounded-[20px] bg-cream focus-within:ring-2 focus-within:ring-pink-400">
        <div
          aria-hidden="true"
          className="min-h-10 whitespace-pre-wrap break-words px-4 py-2 text-base leading-6 text-ink"
        >
          {parts.map((part, idx) => (
            <span key={idx} className={part.userId ? 'text-berry' : undefined}>
              {part.text}
            </span>
          ))}
          {/* Keeps the last line's height when it is empty */}
          {'\u200b'}
        </div>
        <textarea
          ref={inputRef}
          rows={1}
          enterKeyHint="send"
          aria-label="Write a comment"
          placeholder="Comment, or @ to tag a friend"
          autoComplete="off"
          value={text}
          onFocus={loadPeople}
          onBlur={() => setTag(null)}
          onChange={(e) => {
            // Pasted line breaks become spaces, so a comment stays one paragraph
            setText(e.target.value.replace(/[\r\n]+/g, ' '))
            followCursor(e.target)
          }}
          onSelect={(e) => followCursor(e.target)}
          onKeyDown={handleKeyDown}
          className="comment-input absolute inset-y-0 h-full resize-none overflow-hidden whitespace-pre-wrap break-words bg-transparent px-4 py-2 text-base leading-6 text-transparent caret-ink placeholder:text-muted focus:outline-none"
        />
      </div>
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
