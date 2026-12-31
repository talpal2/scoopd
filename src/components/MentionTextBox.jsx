import { useLayoutEffect, useRef, useState } from 'react'
import { findUnfinishedTag, insertTag, matchPeople, splitComment } from '../lib/commentTags'

/**
 * Words with the people tagged in them in pink. Tapping one opens their profile when
 * `onSelectUser` is given. Without it they are only pink, for places that can't open one.
 */
export function TaggedWords({ text, tags, onSelectUser }) {
  return splitComment(text, tags).map((part, idx) => {
    if (!part.userId) return <span key={idx}>{part.text}</span>
    if (!onSelectUser) {
      return (
        <span key={idx} className="font-semibold text-berry">
          {part.text}
        </span>
      )
    }
    return (
      <button
        key={idx}
        type="button"
        onClick={() => onSelectUser(part.userId)}
        className="font-semibold text-berry hover:underline"
      >
        {part.text}
      </button>
    )
  })
}

/**
 * A text box where typing @ lists the people who can be tagged. It grows with its words.
 * The list opens above the nearest `relative` element around it, and is as wide as that.
 */
export default function MentionTextBox({
  value,
  onChange,
  people, // Who can be tagged. Null until loaded
  savedTags = [], // Already tagged in these words, even if they can't be anymore
  onNeedPeople,
  onSend, // With this, Return sends. Without it, Return starts a new line
  label,
  placeholder,
  boxClassName,
  textClassName, // Height and top and bottom space, for the box and the words alike
}) {
  const [tag, setTag] = useState(null) // The @name being typed
  const [highlighted, setHighlighted] = useState(0)
  const inputRef = useRef(null)
  const nextCursorRef = useRef(null)

  // After picking someone, typing goes on right behind their name
  useLayoutEffect(() => {
    if (nextCursorRef.current === null) return
    inputRef.current?.setSelectionRange(nextCursorRef.current, nextCursorRef.current)
    nextCursorRef.current = null
  }, [value])

  const matches = tag && people ? matchPeople(people, tag.query) : []
  // With the whole username typed, Return goes on instead of picking
  const isTyped = matches.some((person) => person.username.toLowerCase() === tag?.query)
  // Pink as soon as the name is someone who will really be tagged
  const parts = splitComment(value, [
    ...savedTags,
    ...(people || []).map((person) => ({
      username: person.username,
      tagged_user_id: person.id,
    })),
  ])

  function followCursor(input) {
    const next = findUnfinishedTag(input.value, input.selectionStart ?? input.value.length)
    if (next) onNeedPeople?.()
    if (next?.start !== tag?.start || next?.query !== tag?.query) {
      setTag(next)
      setHighlighted(0)
    }
  }

  function pickPerson(person) {
    const next = insertTag(value, tag.start, person.username)
    nextCursorRef.current = next.cursor
    onChange(next.text)
    setTag(null)
  }

  function handleKeyDown(e) {
    const isReturn = e.key === 'Enter' && !e.nativeEvent.isComposing
    if (tag && e.key === 'Escape') {
      // Closes only the list, not the card it is on
      e.stopPropagation()
      setTag(null)
    } else if (matches.length > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setHighlighted((highlighted + step + matches.length) % matches.length)
    } else if (isReturn && matches.length > 0 && !isTyped) {
      e.preventDefault()
      pickPerson(matches[highlighted] || matches[0])
    } else if (isReturn && onSend) {
      e.preventDefault()
      setTag(null)
      onSend()
    }
  }

  return (
    <div className="min-w-0 flex-1">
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
      <div
        className={`relative bg-cream focus-within:ring-2 focus-within:ring-pink-400 ${boxClassName}`}
      >
        <div
          aria-hidden="true"
          className={`whitespace-pre-wrap break-words px-4 text-base leading-6 text-ink ${textClassName}`}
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
          enterKeyHint={onSend ? 'send' : undefined}
          aria-label={label}
          placeholder={placeholder}
          autoComplete="off"
          value={value}
          onFocus={onNeedPeople}
          onBlur={() => setTag(null)}
          onChange={(e) => {
            // Where Return sends, pasted line breaks become spaces
            onChange(onSend ? e.target.value.replace(/[\r\n]+/g, ' ') : e.target.value)
            followCursor(e.target)
          }}
          onSelect={(e) => followCursor(e.target)}
          onKeyDown={handleKeyDown}
          className={`comment-input absolute inset-y-0 h-full resize-none overflow-hidden whitespace-pre-wrap break-words bg-transparent px-4 text-base leading-6 text-transparent caret-ink placeholder:text-muted focus:outline-none ${textClassName}`}
        />
      </div>
    </div>
  )
}
