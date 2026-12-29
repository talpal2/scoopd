/** How far the page has to come down for letting go to refresh, in pixels. */
export const REFRESH_AT = 56

/** The page never comes down further than this, however long the pull. */
const FARTHEST = 130

/**
 * How far the page comes down for a pull of this many pixels. It starts close to the
 * finger and gets heavier, so it never stops suddenly.
 */
export function getPullOffset(pulled) {
  if (!(pulled > 0)) return 0
  return FARTHEST * (1 - Math.exp((-0.65 * pulled) / FARTHEST))
}

/** How full the ring is, from 0 to 1. Full means letting go refreshes. */
export function getPullProgress(offset) {
  return Math.min(1, Math.max(0, offset / REFRESH_AT))
}
