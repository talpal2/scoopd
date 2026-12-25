let nextId = 1

/**
 * A made-up scoop, in the shape the app loads from the database. Give only what
 * the test is about. `separately` is for flavors with their own ratings, like
 * { Mint: 4, Fudge: 5 }.
 */
export function makeScoop({
  flavor = 'Vanilla',
  style = 'Traditional Scoop',
  shop = { id: 'shop' },
  separately,
  ...details
} = {}) {
  return {
    id: `scoop-${nextId++}`,
    // A Wednesday
    created_at: new Date(2026, 11, 16, 17).toISOString(),
    rating: 4,
    vessel: 'Sundae',
    is_at_home: false,
    photo_url: null,
    tasting_notes: [],
    flavors: { name: flavor, base_style: style, makers: { parent_maker_id: null, ...shop } },
    flavor_breakdown: separately
      ? {
          mode: 'individual',
          items: Object.entries(separately).map(([name, rating]) => ({
            flavor_id: name,
            name,
            base_style: style,
            rating,
          })),
        }
      : null,
    ...details,
  }
}
