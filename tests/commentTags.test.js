import { describe, expect, test } from 'vitest'
import { findUnfinishedTag, insertTag, matchPeople, splitComment } from '../src/lib/commentTags'

describe('Typing a tag', () => {
  test.each([
    ['@', { start: 0, query: '' }],
    ['so good @Ma', { start: 8, query: 'ma' }],
    ['(@max', { start: 1, query: 'max' }],
    ['@max ', null],
    ['no tag', null],
    ['me@example', null],
    ['@@max', null],
  ])('%j', (text, expected) => {
    expect(findUnfinishedTag(text)).toEqual(expected)
  })

  test('goes by where the cursor is', () => {
    expect(findUnfinishedTag('hi @ma yum', 6)).toEqual({ start: 3, query: 'ma' })
    expect(findUnfinishedTag('hi @ma yum', 10)).toBeNull()
  })

  test('picking someone replaces what was typed and keeps the rest', () => {
    expect(insertTag('hi @ma', 3, 'mango_max')).toEqual({ text: 'hi @mango_max ', cursor: 14 })
    expect(insertTag('hi @ma yum', 3, 'mango_max')).toEqual({
      text: 'hi @mango_max yum',
      cursor: 14,
    })
  })

  test('finds people by username or any part of their name', () => {
    const people = [
      { username: 'mango_max', display_name: 'Max Power' },
      { username: 'olive', display_name: null },
    ]
    const found = (query) => matchPeople(people, query).map((person) => person.username)
    expect(found('')).toEqual(['mango_max', 'olive'])
    expect(found('man')).toEqual(['mango_max'])
    expect(found('pow')).toEqual(['mango_max'])
    expect(found('ol')).toEqual(['olive'])
    expect(found('zz')).toEqual([])
  })
})

describe('Showing a comment', () => {
  const tags = [
    { username: 'max', tagged_user_id: 'id-max' },
    { username: 'olive', tagged_user_id: 'id-olive' },
  ]

  test('tags become links and the words stay the same', () => {
    const body = 'Try it @max @Olive, or ask max@max.com and @maxine!'
    const parts = splitComment(body, tags)
    expect(parts.map((part) => part.text).join('')).toBe(body)
    expect(parts.filter((part) => part.userId)).toEqual([
      { text: '@max', userId: 'id-max' },
      { text: '@Olive', userId: 'id-olive' },
    ])
  })

  test('without saved tags, everything is plain text', () => {
    expect(splitComment('hi @max', undefined)).toEqual([{ text: 'hi @max' }])
    expect(splitComment('', [])).toEqual([])
  })
})
