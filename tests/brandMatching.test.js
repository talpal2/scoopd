import { describe, expect, it } from 'vitest'
import { getBrandOfShop, resolveCatalogBrandToMaker } from '../src/lib/brandMatching'

const name = "Jeni's Splendid Ice Creams"
const houston = { id: 'h', name, type: 'parlor', address: '375 W 19th St', city: 'Houston' }
const pints = { id: 'p', name, type: 'packaged_brand', address: null, city: null }

/** A database with these rows. Adding one gives it the id "new", or fails with `error`. */
function makeDatabase(rows, error = null) {
  return {
    from() {
      const query = {
        select: () => query,
        ilike: () => query,
        is: () => query,
        limit: async () => ({ data: rows, error: null }),
        insert: (row) => ({
          select: () => ({
            single: async () => ({ data: error ? null : { ...row, id: 'new' }, error }),
          }),
        }),
      }
      return query
    },
  }
}

describe('picking a store-bought brand', () => {
  it('never saves its pints to one of its shops', async () => {
    const { maker } = await resolveCatalogBrandToMaker({
      entry: { name },
      makers: [houston],
      supabase: makeDatabase([houston]),
    })
    expect(maker).toMatchObject({ id: 'new', type: 'packaged_brand' })
  })

  it('uses the brand when it’s already saved', async () => {
    const supabase = makeDatabase([houston, pints])
    const { maker } = await resolveCatalogBrandToMaker({ entry: { name }, supabase })
    expect(maker.id).toBe('p')
  })

  it('says so when it can’t be saved, instead of using a shop', async () => {
    const supabase = makeDatabase([houston], { code: '23505' })
    await expect(resolveCatalogBrandToMaker({ entry: { name }, supabase })).rejects.toBeTruthy()
  })
})

describe('the brand of a shop’s store-bought pints', () => {
  it.each([
    ['Van Leeuwen Ice Cream', 'Van Leeuwen'],
    ['Salt and Straw', 'Salt & Straw'],
    ["Joe's Tiny Creamery", "Joe's Tiny Creamery"],
  ])('%s is %s', (shop, brand) => {
    expect(getBrandOfShop({ name: shop }).name).toBe(brand)
  })
})
