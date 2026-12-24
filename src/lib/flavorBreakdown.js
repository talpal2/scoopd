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

/** Each style in a check-in once. Only flavors rated separately can have more than one. */
export function getCheckInStyles(checkIn) {
  const entries = getCheckInFlavorEntries(checkIn)
  const isIndividual = checkIn?.flavor_breakdown?.mode === 'individual' && entries.length > 1
  const styles = isIndividual
    ? entries.map((entry) => entry.baseStyle)
    : [normalizeIceCreamStyle(checkIn?.flavors?.base_style) || entries[0]?.baseStyle]
  return [...new Set(styles.filter(Boolean))]
}

/** The style as a card shows it: its name, or "Various Styles" when the flavors differ. */
export function getStyleLabel(checkIn) {
  const styles = getCheckInStyles(checkIn)
  return styles.length > 1 ? 'Various Styles' : styles[0] || ''
}

/** Best rated first. Flavors with the same rating stay in the order they were entered. */
export function sortFlavorsByRating(flavors) {
  return [...flavors].sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0))
}

export function isComboCheckIn(checkIn) {
  if (checkIn?.flavor_breakdown?.mode === 'combo') return true
  if (checkIn?.flavor_breakdown?.mode === 'individual') return false
  return Boolean(checkIn?.flavors?.name?.includes(' + '))
}

/** A combo is saved as one name, "Mint + Fudge". */
export function splitComboName(name) {
  return String(name || '')
    .split(' + ')
    .map((part) => part.trim())
    .filter(Boolean)
}

/**
 * Everything a card needs to show a check-in's flavors: `flavors` ([{ name, rating }], best
 * rated first), whether they were `ratedSeparately`, `isCombo`, and the overall `rating`,
 * which is the average when they were rated separately.
 */
export function getFlavorSummary(checkIn) {
  const entries = getCheckInFlavorEntries(checkIn)
  const rating = Number(checkIn?.rating ?? 0)

  if (checkIn?.flavor_breakdown?.mode === 'individual' && entries.length > 1) {
    const flavors = sortFlavorsByRating(entries)
    return {
      flavors,
      ratedSeparately: true,
      isCombo: false,
      rating: flavors.reduce((sum, f) => sum + Number(f.rating || 0), 0) / flavors.length,
      title: flavors.map((f) => f.name).join(' + '),
    }
  }

  const isCombo = isComboCheckIn(checkIn)
  const title = checkIn?.flavors?.name || entries[0]?.name || 'Scoop'
  const names = isCombo ? splitComboName(title) : [title]
  return {
    flavors: names.map((name) => ({ name, rating })),
    ratedSeparately: false,
    isCombo,
    rating,
    title,
  }
}

/** One decimal, or two when they matter: "4.5", "4.33". */
export function formatRating(value) {
  const num = Number(value ?? 0)
  if (!Number.isFinite(num)) return '0.0'
  const hundredths = Math.round(num * 100)
  return (hundredths / 100).toFixed(hundredths % 10 === 0 ? 1 : 2)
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