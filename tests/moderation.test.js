import { readFileSync } from 'node:fs'
import { describe, expect, test, vi } from 'vitest'
import { accountDeletedEmail, removedEmail } from '../supabase/functions/moderate/emails.ts'

vi.mock('../src/lib/supabase', () => ({ supabase: {} }))
const { groupReports } = await import('../src/lib/moderation')

test('several reports about one scoop or comment become one card', () => {
  const reports = [
    { id: '1', checkin_id: 'scoop', comment_id: null, note: 'Spam or fake' },
    { id: '2', checkin_id: null, comment_id: 'comment', note: 'Mean or bullying' },
    { id: '3', checkin_id: 'scoop', comment_id: null, note: 'Sexual or violent' },
  ]
  const groups = groupReports(reports)
  expect(groups.map((group) => group.id)).toEqual(['1', '2'])
  expect(groups[0].reports.map((report) => report.id)).toEqual(['1', '3'])
})

describe('the emails about something deleted', () => {
  const removed = (more) =>
    removedEmail({ isComment: true, name: 'Pepper', flavor: 'Mint', words: 'Gross', notes: [], ...more })

  test('say what was removed and why, but never what a reporter typed', () => {
    const { subject, text } = removed({
      notes: ['Spam or fake: my sister Pia saw this', 'Something else: it was Pia', 'Made up by Pia', null],
    })
    expect(subject).toBe('Your comment was removed from Scoop’d!')
    expect(text).toContain('your comment on Mint')
    expect(text).toContain('Reported as: Spam or fake.')
    expect(text).not.toContain('Pia')
  })

  test('leave out what isn’t known', () => {
    const { text } = removed({ isComment: false, flavor: null, words: null })
    expect(text).toContain('reported your scoop, and')
    expect(text).not.toMatch(/Reported as|It said|null|undefined/)
  })

  test('know every reason on the report card', () => {
    const card = readFileSync('src/components/ReportContentDialog.jsx', 'utf8')
    const reasons = card.match(/REASONS = \[(.*), OTHER\]/)[1].replaceAll("'", '').split(', ')
    for (const reason of reasons) {
      expect(removed({ notes: [reason] }).text).toContain(`Reported as: ${reason}.`)
    }
  })

  test('about an account say who deleted it', () => {
    expect(accountDeletedEmail({ name: 'Pepper', byAdmin: true }).text).toContain('An admin deleted')
    expect(accountDeletedEmail({ name: 'Pepper', byAdmin: false }).text).toContain('You deleted')
  })
})
