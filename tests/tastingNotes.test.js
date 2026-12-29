import { describe, expect, it } from 'vitest'
import { addTypedNote } from '../src/lib/tastingNotes'

describe('adding a typed tasting note', () => {
  it('adds the note after the picked ones', () => {
    expect(addTypedNote(['Creamy'], ' smoky ', [])).toEqual(['Creamy', 'smoky'])
  })

  it('changes nothing when the box is blank', () => {
    expect(addTypedNote(['Creamy'], '   ', [])).toEqual(['Creamy'])
  })

  it('never adds a note twice, whatever the capitals or dashes', () => {
    expect(addTypedNote(['Creamy'], 'creamy', [])).toEqual(['Creamy'])
    expect(addTypedNote(['Dairy-Free'], 'dairy free', [])).toEqual(['Dairy-Free'])
  })

  it("uses the app's spelling for a note it knows", () => {
    expect(addTypedNote([], 'dairy free', [])).toEqual(['Dairy-Free'])
    expect(addTypedNote([], 'creamy', [])).toEqual(['Creamy'])
  })
})
