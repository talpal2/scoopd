import { describe, expect, it } from 'vitest'
import { sanitizeRating } from '../src/components/ScoopModalShared'
import { formatRating, getAverageRating, getFlavorSummary } from '../src/lib/flavorBreakdown'
import { makeScoop } from './makeScoop'

describe('the overall rating on a card', () => {
  it('is the exact average when flavors are rated separately', () => {
    // The saved rating is rounded to a half, so it can't be the one shown
    const scoop = makeScoop({ rating: 4.5, separately: { Mint: 4.5, Fudge: 4 } })
    expect(getFlavorSummary(scoop)).toMatchObject({ rating: 4.25, ratedSeparately: true })
  })

  it('averages any number of flavors', () => {
    const scoop = makeScoop({ separately: { Mint: 5, Fudge: 4, Vanilla: 4.5, Peach: 2.5 } })
    expect(getFlavorSummary(scoop).rating).toBe(4)
  })

  it('counts a flavor rated 0', () => {
    expect(getFlavorSummary(makeScoop({ separately: { Mint: 0, Fudge: 5 } })).rating).toBe(2.5)
  })

  it('is the one rating given to a combo', () => {
    const summary = getFlavorSummary(makeScoop({ flavor: 'Mint + Fudge', rating: 3.5 }))
    expect(summary).toMatchObject({ rating: 3.5, ratedSeparately: false, isCombo: true })
    expect(summary.flavors.map((flavor) => flavor.name)).toEqual(['Mint', 'Fudge'])
  })

  it('lists the best rated flavor first, and ties as entered', () => {
    const { flavors } = getFlavorSummary(
      makeScoop({ separately: { Mint: 3, Fudge: 5, Vanilla: 3 } })
    )
    expect(flavors.map((flavor) => flavor.name)).toEqual(['Fudge', 'Mint', 'Vanilla'])
  })
})

describe('the Average on a profile', () => {
  it('uses the exact rating of each scoop, like the cards do', () => {
    const separately = makeScoop({ rating: 4.5, separately: { Mint: 4.5, Fudge: 4 } })
    expect(getAverageRating([separately])).toBe(4.25)
    expect(getAverageRating([separately, makeScoop({ rating: 3.75 })])).toBe(4)
  })

  it('counts a scoop with several flavors as one scoop', () => {
    const flight = makeScoop({ separately: { Mint: 5, Fudge: 5, Vanilla: 5 } })
    expect(getAverageRating([flight, makeScoop({ rating: 3 })])).toBe(4)
  })

  it('is empty before the first scoop', () => {
    expect(getAverageRating([])).toBeNull()
  })
})

it.each([
  [4, '4.0'],
  [4.5, '4.5'],
  [4.25, '4.25'],
  [13 / 3, '4.33'],
  [0, '0.0'],
  [null, '0.0'],
])('a rating of %s is written %s', (rating, text) => {
  expect(formatRating(rating)).toBe(text)
})

it.each([
  [4.5, 4.5],
  [4.3, 4.5],
  [4.2, 4],
  [9, 5],
  [-1, 0],
  [0, 0],
])('a rating of %s is saved as %s', (rating, saved) => {
  expect(sanitizeRating(rating)).toBe(saved)
})
