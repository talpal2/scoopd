import { ICE_CREAM_STYLES, MILKSHAKE } from '../constants/iceCreamOptions'

// A milkshake is a style and a vessel at once: picking either picks the other. Its flavors
// are blended together, so they only ever get one rating.

/** Every flavor as part of a milkshake, remembering the style it had. */
export function blendFlavors(flavors) {
  return flavors.map((flavor) =>
    flavor.baseStyle === MILKSHAKE
      ? flavor
      : { ...flavor, baseStyle: MILKSHAKE, styleBeforeShake: flavor.baseStyle }
  )
}

/** The flavors when it isn't a milkshake after all, each in the style it had before. */
export function unblendFlavors(flavors) {
  return flavors.map((flavor) =>
    flavor.baseStyle === MILKSHAKE
      ? { ...flavor, baseStyle: flavor.styleBeforeShake || ICE_CREAM_STYLES[0] }
      : flavor
  )
}

/**
 * The style to use with a suggested flavor. Someone else's milkshake doesn't turn your cone
 * into one, and a suggestion doesn't undo your milkshake.
 */
export function getSuggestedStyle(suggested, current) {
  if (!suggested) return current === MILKSHAKE ? current : ICE_CREAM_STYLES[0]
  return suggested === MILKSHAKE || current === MILKSHAKE ? current : suggested
}
