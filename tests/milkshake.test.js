import { describe, expect, it } from 'vitest'
import { ICE_CREAM_STYLES, MILKSHAKE, VESSELS } from '../src/constants/iceCreamOptions'
import { blendFlavors, getSuggestedStyle, unblendFlavors } from '../src/lib/milkshake'

const flavors = [
  { id: 1, name: 'Mint', baseStyle: 'Gelato' },
  { id: 2, name: 'Fudge', baseStyle: 'Custard' },
]
const styles = (list) => list.map((flavor) => flavor.baseStyle)

describe('milkshakes', () => {
  it('are both a style and a vessel', () => {
    expect(ICE_CREAM_STYLES).toContain(MILKSHAKE)
    expect(VESSELS).toContain(MILKSHAKE)
  })

  it('make every flavor a milkshake', () => {
    expect(styles(blendFlavors(flavors))).toEqual([MILKSHAKE, MILKSHAKE])
  })

  it('give each flavor its style back when it is not one after all', () => {
    expect(styles(unblendFlavors(blendFlavors(blendFlavors(flavors))))).toEqual(['Gelato', 'Custard'])
  })

  it('leave no flavor a milkshake when an old one is changed', () => {
    expect(styles(unblendFlavors([{ id: 1, baseStyle: MILKSHAKE }]))).toEqual([ICE_CREAM_STYLES[0]])
  })

  it('are never started or undone by a suggested flavor', () => {
    expect(getSuggestedStyle(MILKSHAKE, 'Gelato')).toBe('Gelato')
    expect(getSuggestedStyle('Gelato', MILKSHAKE)).toBe(MILKSHAKE)
    expect(getSuggestedStyle(null, MILKSHAKE)).toBe(MILKSHAKE)
    expect(getSuggestedStyle('Gelato', 'Sorbet')).toBe('Gelato')
  })
})
