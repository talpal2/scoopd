// Stay lowercase in the middle of a name: "Cookies and Cream", "Dulce de Leche"
const SMALL_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'n', 'nor', 'of',
  'on', 'or', 'the', 'to', 'with',
  'al', 'au', 'aux', 'con', 'de', 'del', 'des', 'di', 'du', 'e', 'et', 'la', 'le', 'y', 'à',
])

const ABBREVIATIONS = new Set(['bbq', 'pb'])

// Letters, plus any apostrophes inside or after them, so "s'mores" is one word
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu

/**
 * Puts a flavor name in Title Case. It only ever adds capitals: a word that
 * already has one ("McConnell's", "PB&J") is left as it was typed.
 */
export function toFlavorTitleCase(name) {
  const clean = String(name || '').trim().replace(/\s+/g, ' ')
  const words = [...clean.matchAll(WORD)]

  return clean.replace(WORD, (word, offset) => {
    if (word !== word.toLowerCase()) return word
    if (ABBREVIATIONS.has(word)) return word.toUpperCase()

    const isFirst = offset === words[0].index
    const isLast = offset === words[words.length - 1].index
    const startsNewPart = /[+:(/]\s*$/.test(clean.slice(0, offset))
    // "w/ fudge" is short for "with"
    const isShortWith = word === 'w' && clean[offset + 1] === '/'
    if (!isFirst && !isLast && !startsNewPart && SMALL_WORDS.has(word)) return word
    if (!isFirst && isShortWith) return word

    return word.charAt(0).toUpperCase() + word.slice(1)
  })
}

/**
 * The name to use for a flavor row in Log a Scoop or Edit Scoop. `keepName` is
 * the wording to leave alone: what the member typed before it was corrected (so
 * changing it back sticks), or the name an existing scoop already had.
 */
export function getTidyFlavorName({ name, keepName }) {
  const typed = String(name || '').trim()
  return typed === keepName ? typed : toFlavorTitleCase(typed)
}

/** What to change on a flavor row when the member leaves the box, or null. */
export function getFlavorNameCorrection(row) {
  const name = getTidyFlavorName(row)
  return name === row.name ? null : { name, keepName: row.name.trim() }
}
