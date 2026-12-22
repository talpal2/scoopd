// Supabase returns at most 1,000 rows per request and gives no error when it
// leaves the rest out. Use these helpers for any list that can grow past that
// and where a missing row would make a total or a list wrong.
export const MAX_ROWS_PER_REQUEST = 1000

// Ids travel in the web address of the request, which has a length limit.
const MAX_IDS_PER_REQUEST = 150

/**
 * Loads every row of a query, one page at a time.
 *
 * `buildQuery` must return a new query each time it is called, sorted by
 * something unique (add `.order('id')` last), so that no row is skipped or
 * repeated between pages. Pass `limit` to stop after that many rows.
 *
 * Returns `{ data, error }` like Supabase does. If any page fails, `data` is
 * null, so a partial list is never mistaken for the whole one.
 */
export async function fetchAllRows(buildQuery, { limit = Infinity } = {}) {
  const rows = []

  while (rows.length < limit) {
    const pageSize = Math.min(MAX_ROWS_PER_REQUEST, limit - rows.length)
    const { data, error } = await buildQuery().range(
      rows.length,
      rows.length + pageSize - 1
    )
    if (error) return { data: null, error }

    const page = data || []
    rows.push(...page)
    if (page.length < pageSize) break
  }

  // A row added while we were loading shifts the later pages, which can repeat one.
  const seenIds = new Set()
  const data = rows.filter((row) => {
    if (!row?.id) return true
    if (seenIds.has(row.id)) return false
    seenIds.add(row.id)
    return true
  })

  return { data, error: null }
}

/**
 * Loads every row that matches a list of ids, asking for a few ids at a time.
 * `buildQuery` receives one group of ids and follows the rules above. Rows come
 * back grouped by request, so sort them afterwards if the order matters.
 */
export async function fetchAllByIds(ids, buildQuery) {
  const uniqueIds = Array.from(new Set((ids || []).filter(Boolean)))
  const groups = []
  for (let i = 0; i < uniqueIds.length; i += MAX_IDS_PER_REQUEST) {
    groups.push(uniqueIds.slice(i, i + MAX_IDS_PER_REQUEST))
  }

  const results = await Promise.all(
    groups.map((group) => fetchAllRows(() => buildQuery(group)))
  )
  const failed = results.find((result) => result.error)
  if (failed) return { data: null, error: failed.error }
  return { data: results.flatMap((result) => result.data), error: null }
}
