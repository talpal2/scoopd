import { PACKAGED_BRAND_CATALOG } from '../constants/iceCreamBrands'

const VALID_MAKER_TYPES = new Set([
  'parlor',
  'packaged_brand',
  'both',
  'at_home',
])

export function normalizeBrandKey(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function normalizeMakerType(type) {
  return VALID_MAKER_TYPES.has(type) ? type : 'packaged_brand'
}

export function findCatalogBrandMatches(
  query,
  catalog = PACKAGED_BRAND_CATALOG,
  limit = 6
) {
  const safeCatalog = Array.isArray(catalog) ? catalog : PACKAGED_BRAND_CATALOG
  const q = normalizeBrandKey(query)
  if (!q) return safeCatalog.slice(0, limit)

  return safeCatalog
    .filter((entry) => {
      if (!entry?.name) return false
      const nameKey = normalizeBrandKey(entry.name)
      if (nameKey.includes(q)) return true

      return (entry.aliases || []).some((alias) => {
        const aliasKey = normalizeBrandKey(alias)
        if (!aliasKey) return false
        if (q.length <= 2) {
          return aliasKey === q || aliasKey.startsWith(`${q} `)
        }
        return aliasKey.includes(q)
      })
    })
    .slice(0, limit)
}

export function filterCatalogAgainstMakers(
  catalog = PACKAGED_BRAND_CATALOG,
  makers = []
) {
  const safeCatalog = Array.isArray(catalog) ? catalog : PACKAGED_BRAND_CATALOG
  const savedKeys = new Set()

  for (const maker of makers || []) {
    // Don't let a parlor-only row suppress a packaged-brand suggestion at home
    if (!maker?.name || maker.type === 'parlor') continue
    savedKeys.add(normalizeBrandKey(maker.name))
  }

  return safeCatalog.filter((entry) => {
    if (!entry?.name) return false
    const entryKeys = [entry.name, ...(entry.aliases || [])]
      .map(normalizeBrandKey)
      .filter(Boolean)
    return !entryKeys.some((k) => savedKeys.has(k))
  })
}

/**
 * Resolves a catalog/suggestion brand entry into a real `public.makers` row:
 * 1. Matches existing `makers` state by normalized name or alias.
 * 2. Checks Supabase `makers` case-insensitively in case another client added it.
 * 3. Inserts a new `makers` row if missing, returning `{ maker, created }`.
 */
export async function resolveCatalogBrandToMaker({
  entry,
  makers = [],
  supabase,
  userId,
}) {
  const canonicalName = String(
    entry?.name || entry?.canonical_name || ''
  ).trim()
  if (!canonicalName) {
    throw new Error('Brand name is required to resolve a maker.')
  }

  const candidateKeys = new Set(
    [canonicalName, ...(entry?.aliases || [])]
      .map(normalizeBrandKey)
      .filter(Boolean)
  )
  const targetType = normalizeMakerType(entry?.type || entry?.maker_type)

  // 1. Check in-memory makers first (name or alias match)
  const localMatch = (makers || []).find((m) =>
    candidateKeys.has(normalizeBrandKey(m?.name))
  )
  if (localMatch) {
    return { maker: localMatch, created: false }
  }

  if (!supabase) {
    return {
      maker: { name: canonicalName, type: targetType },
      created: false,
    }
  }

  // 2. Check Supabase makers (case-insensitive exact match)
  const { data: existingRows, error: lookupError } = await supabase
    .from('makers')
    .select('*')
    .ilike('name', canonicalName)
    .limit(5)

  if (lookupError) throw lookupError

  const dbMatch = (existingRows || []).find((m) =>
    candidateKeys.has(normalizeBrandKey(m?.name))
  )
  if (dbMatch) {
    return { maker: dbMatch, created: false }
  }

  // 3. Insert new maker row
  const payload = {
    name: canonicalName,
    type: targetType,
    ...(userId ? { created_by: userId } : {}),
  }

  const { data: inserted, error: insertError } = await supabase
    .from('makers')
    .insert(payload)
    .select('*')
    .single()

  if (insertError) {
    if (insertError.code === '23505') {
      const { data: raced, error: raceLookupError } = await supabase
        .from('makers')
        .select('*')
        .ilike('name', canonicalName)
        .limit(1)
        .maybeSingle()

      if (!raceLookupError && raced) {
        return { maker: raced, created: false }
      }
    }
    throw insertError
  }

  return { maker: inserted, created: true }
}