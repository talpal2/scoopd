import { expect, test, vi } from 'vitest'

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
