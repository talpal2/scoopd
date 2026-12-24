import { FLAVOR_NOTES } from '../constants/flavorNotes'

/** The most notes suggested from flavor names, however many flavors there are. */
export const FLAVOR_NOTE_LIMIT = 5

const PHRASE_NOTES = new Map(
  FLAVOR_NOTES.flatMap(([phrases, notes]) =>
    phrases.split('|').map((phrase) => [phrase, notes])
  )
)
const LONGEST_PHRASE = Math.max(
  ...[...PHRASE_NOTES.keys()].map((phrase) => phrase.split(' ').length)
)

function toWords(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’‘]/g, '')
    .replace(/&/g, ' and ')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

/** "berries" -> "berry", "peaches" -> "peach", "reeses" -> "reese" */
function findPhraseNotes(phrase) {
  const spellings = [
    phrase,
    phrase.replace(/ies$/, 'y'),
    phrase.replace(/es$/, ''),
    phrase.replace(/s$/, ''),
  ]
  const known = spellings.find((spelling) => PHRASE_NOTES.has(spelling))
  return known ? PHRASE_NOTES.get(known) : null
}

/** One list of notes per ingredient found in a flavor name, in the order named. */
function getIngredientNotes(name) {
  const words = toWords(name)
  const found = []

  let start = 0
  while (start < words.length) {
    let length = Math.min(LONGEST_PHRASE, words.length - start)
    let notes = null
    while (length > 0) {
      notes = findPhraseNotes(words.slice(start, start + length).join(' '))
      if (notes) break
      length -= 1
    }
    if (notes) found.push(notes)
    start += Math.max(length, 1)
  }
  return found
}

/** Takes one from each list in turn, so no list crowds out the others. */
function takeTurns(lists) {
  const longest = Math.max(0, ...lists.map((list) => list.length))
  return Array.from({ length: longest }, (_, turn) =>
    lists.filter((list) => turn < list.length).map((list) => list[turn])
  ).flat()
}

/**
 * Tasting notes that suit the flavors being logged, or an empty list when the
 * names give no clue ("Xmas Story"). Flavors, and the ingredients within each,
 * take turns: "Chocolate Peanut Butter" gets some of each.
 */
export function suggestTastingNotes(flavorNames) {
  const ingredients = takeTurns(flavorNames.map(getIngredientNotes))
  return [...new Set(takeTurns(ingredients))].slice(0, FLAVOR_NOTE_LIMIT)
}
