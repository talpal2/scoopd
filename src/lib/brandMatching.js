import { PACKAGED_BRAND_CATALOG } from '../constants/iceCreamBrands'

const BRAND_SUFFIX_PATTERN =
  /\b(ice\s*cream|icecream|gelato|gelateria|creamery|parlor|parlour|frozen\s*yogurt|froyo|custard|sorbet|shoppe|shop|company|co)\b/g

export function normalizeBrandKey(value = '') {
  const base = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')

  if (!base) return ''

  const stripped = base
    .replace(BRAND_SUFFIX_PATTERN, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  // Keep the original normalized key if stripping would wipe out the entire name
  return (stripped || base).replace(/\s+/g, ' ')
}

/**
 * One shop's name written two ways, like "Handel's Ice Cream" and "Handel's
 * Homemade Ice Cream". Only means anything for places close to each other.
 */
export function isSameShopName(a, b) {
  const [first, second] = [a, b].map((name) =>
    normalizeBrandKey(String(name || '').replace(/['’]/g, ''))
  )
  if (!first || !second) return false
  if (first === second) return true
  const [short, long] = first.length < second.length ? [first, second] : [second, first]
  return short.length >= 4 && long.startsWith(`${short} `)
}

function isCanonicalBrandRow(maker) {
  return Boolean(
    maker &&
      !maker.parent_maker_id &&
      !String(maker.address || '').trim() &&
      !String(maker.city || '').trim()
  )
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
    if (!maker?.name || maker.type === 'parlor' || maker.parent_maker_id) {
      continue
    }
    const key = normalizeBrandKey(maker.name)
    if (key) savedKeys.add(key)
  }

  return safeCatalog.filter((entry) => {
    if (!entry?.name) return false
    const entryKeys = [entry.name, ...(entry.aliases || [])]
      .map(normalizeBrandKey)
      .filter(Boolean)
    return !entryKeys.some((k) => savedKeys.has(k))
  })
}

/** The brand of a shop's store-bought pints, for resolveCatalogBrandToMaker. */
export function getBrandOfShop(shop) {
  const key = normalizeBrandKey(shop.name)
  return (
    PACKAGED_BRAND_CATALOG.find((entry) =>
      [entry.name, ...(entry.aliases || [])].some((name) => normalizeBrandKey(name) === key)
    ) || { name: shop.name }
  )
}

/**
 * Resolves a catalog/suggestion brand entry into a canonical `public.makers` row:
 * 1. Prefers an existing canonical (non-branch) row in `makers` state.
 * 2. Checks Supabase `makers` case-insensitively, preferring canonical rows.
 * 3. Inserts a new canonical maker row (`parent_maker_id: null`) if missing.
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
  // This row is the brand itself and has no address, so it is never a parlor.
  // Its shops are saved separately, each with its own address.
  const targetType = 'packaged_brand'

  const localCanonicalMatch = (makers || []).find(
    (m) =>
      candidateKeys.has(normalizeBrandKey(m?.name)) && isCanonicalBrandRow(m)
  )
  if (localCanonicalMatch) {
    return { maker: localCanonicalMatch, created: false }
  }

  if (!supabase) {
    return {
      maker: {
        name: canonicalName,
        type: targetType,
        parent_maker_id: null,
      },
      created: false,
    }
  }

  const { data: existingRows, error: lookupError } = await supabase
    .from('makers')
    .select('*')
    .ilike('name', `%${canonicalName}%`)
    .is('lat', null)
    .limit(20)

  if (lookupError) throw lookupError

  // Never one of the brand's shops: a pint saved there would count in that shop's rating
  const dbCanonicalMatch = (existingRows || []).find(
    (m) => candidateKeys.has(normalizeBrandKey(m?.name)) && isCanonicalBrandRow(m)
  )
  if (dbCanonicalMatch) {
    return { maker: dbCanonicalMatch, created: false }
  }

  const payload = {
    name: canonicalName,
    type: targetType,
    parent_maker_id: null,
    ...(userId ? { created_by: userId } : {}),
  }

  const { data: inserted, error: insertError } = await supabase
    .from('makers')
    .insert(payload)
    .select('*')
    .single()

  if (insertError) {
    if (insertError.code === '23505') {
      const { data: racedRows, error: raceLookupError } = await supabase
        .from('makers')
        .select('*')
        .ilike('name', canonicalName)
        .is('lat', null)
        .limit(10)

      const racedMatch = !raceLookupError && racedRows?.find(isCanonicalBrandRow)
      if (racedMatch) return { maker: racedMatch, created: false }
    }
    throw insertError
  }

  return { maker: inserted, created: true }
}