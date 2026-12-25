import { expect, it } from 'vitest'
import { getFlavorNameCorrection, toFlavorTitleCase } from '../src/lib/flavorName'

it.each([
  ['cookies and cream', 'Cookies and Cream'],
  ['cookies n cream', 'Cookies n Cream'],
  ['dulce de leche', 'Dulce de Leche'],
  ['the best of', 'The Best Of'],
  ["s'mores", "S'mores"],
  ['crème brûlée', 'Crème Brûlée'],
  ['half-baked', 'Half-Baked'],
  ['mint + the fudge', 'Mint + The Fudge'],
  ['vanilla w/ fudge', 'Vanilla w/ Fudge'],
  ['pb cup', 'PB Cup'],
  ['  salted   caramel ', 'Salted Caramel'],
  // Capitals the member typed stay
  ['PB&J', 'PB&J'],
  ["McConnell's vanilla", "McConnell's Vanilla"],
  ['iScream sundae', 'iScream Sundae'],
  ['', ''],
])('"%s" becomes "%s"', (typed, tidy) => {
  expect(toFlavorTitleCase(typed)).toBe(tidy)
})

it('keeps the name as typed when the member changes it back', () => {
  const corrected = getFlavorNameCorrection({ name: 'mint chip' })
  expect(corrected).toEqual({ name: 'Mint Chip', keepName: 'mint chip' })
  expect(getFlavorNameCorrection({ ...corrected, name: 'mint chip' })).toBeNull()
})
