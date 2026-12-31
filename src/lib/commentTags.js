// Tagging people in comments by typing @username. Who really gets tagged is
// decided by the database (scripts/comment-tags/setup.sql), which uses the same
// pattern: an @ that starts a word, so an email address is never a tag.
const TAG_PATTERN = /(^|[^A-Za-z0-9_@])@([A-Za-z0-9_]+)/g
const UNFINISHED_TAG_PATTERN = /(^|[^A-Za-z0-9_@])@([A-Za-z0-9_]*)$/

/** The @name being typed just before the cursor, `{ start, query }`, or null if there is none. */
export function findUnfinishedTag(text, cursor = text.length) {
  const match = text.slice(0, cursor).match(UNFINISHED_TAG_PATTERN)
  if (!match) return null
  return { start: match.index + match[1].length, query: match[2].toLowerCase() }
}

/** Puts a picked person in place of the @name being typed. Gives the new text and cursor. */
export function insertTag(text, start, username) {
  const before = `${text.slice(0, start)}@${username} `
  const after = text.slice(start).replace(/^@[A-Za-z0-9_]*/, '').replace(/^ /, '')
  return { text: before + after, cursor: before.length }
}

/** People whose @username or name has a word starting with what was typed. */
export function matchPeople(people, query) {
  if (!query) return people
  return people.filter((person) =>
    [person.username, ...(person.display_name || '').split(/\s+/)].some((word) =>
      (word || '').toLowerCase().startsWith(query)
    )
  )
}

/**
 * Cuts a comment into plain text and tags, so tags can be links. An @name that
 * isn't in the comment's saved tags stays plain text.
 */
export function splitComment(body, tags) {
  const text = String(body || '')
  const idsByUsername = new Map(
    (tags || []).map((tag) => [tag.username.toLowerCase(), tag.tagged_user_id])
  )
  const parts = []
  let end = 0
  for (const match of text.matchAll(TAG_PATTERN)) {
    const userId = idsByUsername.get(match[2].toLowerCase())
    if (!userId) continue
    const start = match.index + match[1].length
    if (start > end) parts.push({ text: text.slice(end, start) })
    end = match.index + match[0].length
    parts.push({ text: text.slice(start, end), userId })
  }
  if (end < text.length) parts.push({ text: text.slice(end) })
  return parts
}
