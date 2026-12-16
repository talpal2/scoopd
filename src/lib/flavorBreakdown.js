export function normalizeIceCreamStyle(style) {
  const clean = String(style || '').trim()
  if (!clean) return ''
  if (clean.toLowerCase() === 'hard scoop') return 'Traditional Scoop'
  return clean
}

export function getCheckInFlavorEntries(checkIn) {
  const breakdown = checkIn?.flavor_breakdown
  const items = Array.isArray(breakdown?.items) ? breakdown.items : []

  if (breakdown?.mode === 'individual' && items.length > 0) {
    return items.map((item, idx) => ({
      id: item.flavor_id || `${checkIn.id}-item-${idx}`,
      flavorId: item.flavor_id || null,
      name: String(item.name || '').trim(),
      baseStyle: normalizeIceCreamStyle(
        item.base_style || item.baseStyle || checkIn?.flavors?.base_style || ''
      ),
      rating: typeof item.rating === 'number' ? item.rating : Number(checkIn?.rating ?? 0),
      isIndividual: true,
    }))
  }

  const fallbackName = String(
    items[0]?.name || checkIn?.flavors?.name || ''
  ).trim()

  return fallbackName
    ? [
        {
          id: items[0]?.flavor_id || checkIn?.flavor_id || `${checkIn.id}-single`,
          flavorId: items[0]?.flavor_id || checkIn?.flavor_id || null,
          name: fallbackName,
          baseStyle: normalizeIceCreamStyle(
            items[0]?.base_style || items[0]?.baseStyle || checkIn?.flavors?.base_style || ''
          ),
          rating:
            typeof items[0]?.rating === 'number'
              ? items[0].rating
              : Number(checkIn?.rating ?? 0),
          isIndividual: false,
        },
      ]
    : []
}

export function extractUniqueFlavorNames(checkIns = []) {
  const names = []
  for (const ci of checkIns) {
    const entries = getCheckInFlavorEntries(ci)
    for (const entry of entries) {
      if (entry.name) {
        names.push(entry.name)
      }
    }
  }
  return names
}