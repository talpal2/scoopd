import { DAIRY_FREE_NOTE, DEFAULT_TASTING_NOTES } from '../constants/iceCreamOptions'
import { suggestTastingNotes } from './flavorNotes'

/** So "dairy free" and "Dairy-Free" count as the same note */
export function getNoteKey(note) {
  return String(note).trim().toLowerCase().replace(/[\s-]+/g, ' ')
}

export function dedupeNotes(notes) {
  return [...new Map(notes.map((note) => [getNoteKey(note), note])).values()]
}

/**
 * The picked notes plus the one typed in the box. A blank or already picked
 * note changes nothing, and one the app knows gets the app's spelling.
 */
export function addTypedNote(selectedNotes, typedNote, flavorNames) {
  const clean = typedNote.trim()
  const key = getNoteKey(clean)
  if (!key || selectedNotes.some((note) => getNoteKey(note) === key)) {
    return selectedNotes
  }
  const known = [
    DAIRY_FREE_NOTE,
    ...suggestTastingNotes(flavorNames),
    ...DEFAULT_TASTING_NOTES,
  ].find((note) => getNoteKey(note) === key)
  return [...selectedNotes, known || clean]
}
