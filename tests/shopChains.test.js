import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanShops } from '../scripts/shop-list/clean.js'
import { SHOP_CHAINS } from '../src/constants/shopChains'
import { findListedChain, getChainOfBrand } from '../src/lib/shopChains'

// What the made-up database answers
const db = vi.hoisted(() => ({ makers: [], listings: [], isDown: false }))

vi.mock('../src/lib/supabase', () => ({
  supabase: {
    from(table) {
      const rows = () => {
        if (table === 'makers') return { data: db.makers, error: null }
        return db.isDown ? { data: null, error: new Error('down') } : { data: db.listings, error: null }
      }
      const query = {
        select: () => query,
        ilike: () => query,
        order: () => query,
        or: () => query,
        eq: (_, chain) => ((query.isMatch = (row) => row.chain === chain), query),
        like: () => ((query.isMatch = (row) => row.chain.includes('|')), query),
        range: async () => rows(),
        abortSignal: async () => {
          const { data, error } = rows()
          return { data: data?.filter(query.isMatch), error }
        },
      }
      return query
    },
  },
}))
const { loadChain, loadUnsavedChainShops } = await import('../src/lib/chainShops')

const shop = (id, name, city, address, lat, lng) => ({ id, name, city, address, lat, lng, type: 'parlor' })
const brand = (id, name) => ({ id, name, type: 'packaged_brand' })
const listing = (chain, { name, city, address, lat, lng }) => ({ chain, name, city, street: address, lat, lng })

const houston = shop('h', "Jeni's Splendid Ice Creams", 'Houston', '375 W 19th St', 29.803, -95.403)
const raleigh = shop('r', 'Jeni’s Splendid Ice Creams', 'Raleigh', '2014 Cameron St', 35.791, -78.66)
const pints = brand('p', "Jeni's Splendid Ice Creams")
const mitchellsSF = shop('sf', "Mitchell's Ice Cream", 'San Francisco', '688 San Jose Ave', 37.744, -122.423)
const mitchellsOhio = shop('oh', "Mitchell's Ice Cream", 'Cleveland', '11444 Uptown Ave', 41.509, -81.603)

const idsOf = (found) => found?.members.map((maker) => maker.id).sort()

describe('which shops are grouped as a chain', () => {
  afterEach(() => Object.assign(db, { makers: [], listings: [], isDown: false }))

  it('groups confirmed shops and store-bought pints', async () => {
    db.makers = [houston, raleigh, pints]
    db.listings = [listing('jenis', houston), listing('jenis', raleigh)]
    expect(idsOf(await loadChain(houston))).toEqual(['h', 'p', 'r'])
    expect(idsOf(await loadChain(pints))).toEqual(['h', 'p', 'r'])
  })

  it('keeps a shop with a chain’s name apart when it isn’t confirmed', async () => {
    db.makers = [mitchellsSF, mitchellsOhio]
    db.listings = [listing('mitchells-ohio', mitchellsOhio)]
    expect(await loadChain(mitchellsSF)).toBeNull()
    expect(idsOf(await loadChain(mitchellsOhio))).toEqual(['oh'])
  })

  it('never groups by name alone', async () => {
    db.makers = [
      shop('a', 'The Corner Creamery', 'Hillman', '301 State St', 45.066, -83.901),
      shop('b', 'The Corner Creamery', 'Shrub Oak', '1143 E Main St', 41.329, -73.831),
    ]
    expect(await loadChain(db.makers[0])).toBeNull()
  })

  it('groups a chain the monthly update found, and only its own shops', async () => {
    const abbotts = "Abbott's Frozen Custard"
    db.makers = [
      shop('a', abbotts, 'Rochester', '4791 Lake Ave', 43.258, -77.61),
      shop('b', abbotts, 'Lexington', '1 Main St', 42.44, -71.22),
      shop('c', abbotts, 'Portland', '9 Pine St', 45.52, -122.67),
    ]
    db.listings = db.makers.slice(0, 2).map((s) => listing("abbottscustard.com|Abbott's", s))
    const found = await loadChain(db.makers[0])
    expect(found.chain.name).toBe("Abbott's")
    expect(idsOf(found)).toEqual(['a', 'b'])
    expect(await loadChain(db.makers[2])).toBeNull()
  })

  it('groups nothing when the shop list doesn’t answer', async () => {
    db.makers = [houston, raleigh]
    db.isDown = true
    expect(await loadChain(houston)).toBeNull()
  })

  it('finds the chain of a shop nobody has logged at', async () => {
    db.makers = [raleigh]
    db.listings = [listing('jenis', houston), listing('jenis', raleigh)]
    expect(idsOf(await loadChain({ ...houston, id: undefined }))).toEqual(['r'])
  })
})

describe('the shops of a chain nobody has logged at', () => {
  afterEach(() => Object.assign(db, { makers: [], listings: [], isDown: false }))
  const westheimer = shop('w', "Jeni's Splendid Ice Creams", 'Houston', '1 Westheimer Rd', 29.742, -95.39)

  it('leaves out the ones already saved', async () => {
    db.listings = [listing('jenis', houston), listing('jenis', westheimer)]
    const { data } = await loadUnsavedChainShops({ chain: { id: 'jenis' }, members: [houston, pints] })
    expect(data.map((found) => found.address)).toEqual(['1 Westheimer Rd'])
    expect(data[0].id).toBeUndefined()
  })

  it('says so when the shop list doesn’t answer', async () => {
    db.isDown = true
    const { data, error } = await loadUnsavedChainShops({ chain: { id: 'jenis' }, members: [houston] })
    expect(data).toBeNull()
    expect(error).toBeTruthy()
  })
})

describe('the chain of a listed shop', () => {
  it.each([
    ["Jeni's Splendid Ice Creams", 'https://jenis.com/scoop-shops/avalon/', 'jenis'],
    ['Ben & Jerry’s', 'http://www.benjerry.com/houston', 'ben-jerrys'],
    ['Haagen Dazs Ice Cream Shop', 'https://www.icecream.com/us', 'haagen-dazs'],
    ["Handel's Homemade Ice Cream - Hurst", 'handelsicecream.com', 'handels'],
    ["Mitchell's Ice Cream", 'https://mitchellshomemade.com', 'mitchells-ohio'],
    ["Mitchell's Ice Cream", 'https://www.mitchellsicecream.com', ''],
    ["Jeni's Ugly Pies", 'https://jenisuglypies.com', ''],
    ["Jeni's Splendid Ice Creams", 'https://notjenis.com', ''],
    ["Jeni's Splendid Ice Creams", null, ''],
    ['La Michoacana', 'https://www.lamichoacanameatmarket.com', ''],
    ['The Scoop', 'https://jenis.com', ''],
  ])('%s with %s is "%s"', (name, website, chain) => {
    expect(findListedChain({ name, websites: website && [website] })).toBe(chain)
  })

  it('is saved with the monthly list', () => {
    const [kept] = cleanShops([
      { id: 'x', name: "Jeni's Splendid Ice Creams", category: 'ice_cream_shop', street: '1 Test St', city: 'Testville', state: 'OH', lat: 40.5, lng: -83.5, confidence: 0.99, status: 'open', websites: ['https://jenis.com'] },
    ]).filter((s) => s.id === 'x')
    expect(kept.chain).toBe('jenis')
  })

  it.each([
    ["Culver's", 'burger_restaurant', 'https://www.culvers.com/restaurants/phoenix-metro', 'culvers'],
    ["Bahama Buck's", 'dessert_shop', 'https://bahamabucks.com', 'bahama-bucks'],
    // Not on the chain's website, so nothing says it sells ice cream
    ["Culver's", 'burger_restaurant', 'https://facebook.com/culvers', undefined],
    // Real listings that link to Rita's Italian Ice by mistake
    ["Rita's Grill", 'barbecue_restaurant', 'http://www.ritasfranchises.com', undefined],
    ['Ritas Hair Design', 'beauty_salon', 'http://www.ritasice.com/', undefined],
  ])('lists %s, a %s with %s, as "%s"', (name, category, website, chain) => {
    const found = cleanShops([
      { id: 'x', name, category, street: '1 Test St', city: 'Testville', state: 'OH', lat: 40.5, lng: -83.5, confidence: 0.99, status: 'open', websites: [website] },
    ]).find((s) => s.id === 'x')
    expect(found?.chain).toBe(chain)
  })

  it('counts only pints with exactly the brand’s name', () => {
    expect(getChainOfBrand('Jenis')?.id).toBe('jenis')
    expect(getChainOfBrand("Jeni's Pies")).toBeNull()
    expect(getChainOfBrand("Amy's")).toBeNull()
  })

  it('has one id per chain and plain website names', () => {
    expect(new Set(SHOP_CHAINS.map((chain) => chain.id)).size).toBe(SHOP_CHAINS.length)
    for (const site of SHOP_CHAINS.flatMap((chain) => chain.sites)) {
      expect(site).toMatch(/^([a-z0-9-]+\.)+[a-z]+$/)
    }
  })
})
