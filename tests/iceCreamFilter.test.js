import { describe, expect, it } from 'vitest'
import { couldSellIceCream, getIceCreamLabel, isIceCreamShop } from '../src/lib/iceCreamFilter'

// Each line is a shop's name and what the map calls it
describe('Shops tab', () => {
  it.each([
    ["Joe's", 'ice_cream_shop'],
    ['Bi-Rite Creamery', 'dessert_shop'],
    ["Ben & Jerry's", 'dessert_shop'],
    ['Häagen-Dazs', 'cafe'],
    ['Dairy Queen Grill & Chill', 'fast_food_restaurant'],
    ['La Michoacana', 'dessert_shop'],
    ['The Scoop', 'dessert_shop'],
    ['Sprinkles Cupcakes & Ice Cream', 'cupcake_shop'],
    ["Rita's Italian Ice", undefined],
  ])('shows %s (%s)', (name, label) => {
    expect(isIceCreamShop({ name, categories: [label] })).toBe(true)
  })

  it.each([
    ['Parlour', 'hairdresser'],
    ['The Scoop Salon', 'beauty_salon'],
    ['Ice Cream Records', 'record_store'],
    ['Sprinkles Cupcakes', 'cupcake_shop'],
    ['Cupcakes & Cones', 'dessert_shop'],
    ['Voodoo Doughnut', 'donut_shop'],
    ['Cowgirl Creamery', 'cheese_shop'],
    ['La Michoacana', 'supermarket'],
    ['Corner Cafe', 'cafe'],
    ['The Scoop', undefined],
  ])('hides %s (%s)', (name, label) => {
    expect(isIceCreamShop({ name, categories: [label] })).toBe(false)
  })
})

it('searching by name also finds other places that sell food, but not salons', () => {
  expect(couldSellIceCream({ name: 'Corner Cafe', categories: ['cafe'] })).toBe(true)
  expect(couldSellIceCream({ name: 'Corner Cafe', categories: [] })).toBe(true)
  expect(couldSellIceCream({ name: 'Parlour', categories: ['hairdresser'] })).toBe(false)
})

it.each([
  ['Gelateria Roma', 'Gelato'],
  ['Yo Frozen Yogurt', 'Frozen yogurt'],
  ['La Michoacana', 'Paletas'],
  ['Snow Cones by the Sea', 'Shaved ice'],
  ['The Scoop', 'Ice cream'],
])('%s is labeled %s', (name, label) => {
  expect(getIceCreamLabel({ name })).toBe(label)
})
