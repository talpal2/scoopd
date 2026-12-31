import { CHECKED_SHOPS } from '../constants/shopChains'
import { fetchAllRows } from './fetchAll'
import { distanceMeters, hasValidCoords } from './geoDistance'
import { isLikelySameShop } from './makerMatching'
import { getChainOfBrand, getPossibleChain, parseFoundChain } from './shopChains'
import { countChainListings, findChainListings, loadChainListings } from './shopDirectory'
import { supabase } from './supabase'

/** The confirmed members of a chain among saved shops and brands. */
async function keepChainMembers(chain, makers) {
  const isBrand = (maker) => maker.type === 'packaged_brand'
  const shops = makers.filter(
    (maker) =>
      !isBrand(maker) &&
      hasValidCoords(maker.lat, maker.lng) &&
      (chain.isFound || getPossibleChain(maker.name)?.id === chain.id)
  )
  const listings = [
    ...CHECKED_SHOPS.filter((shop) => shop.chain === chain.id),
    ...(shops.length > 0 ? await findChainListings(chain.id, shops) : []),
  ]
  return makers.filter((maker) =>
    isBrand(maker)
      ? getChainOfBrand(maker.name)?.id === chain.id
      : shops.includes(maker) && listings.some((listing) => isLikelySameShop(maker, listing))
  )
}

/** The chain the monthly update put this shop in by itself, or null when that's unclear. */
async function findUncheckedChain(shop) {
  if (!hasValidCoords(shop?.lat, shop?.lng)) return null
  const listings = (await findChainListings(null, [shop])).filter((listing) =>
    isLikelySameShop(shop, listing)
  )
  const ids = new Set(listings.map((listing) => listing.chain))
  return ids.size === 1 ? parseFoundChain([...ids][0]) : null
}

/**
 * The chain a shop or brand is part of, with every saved shop and brand of that chain:
 * { chain, members, shopCount }, or null when it isn't in one or we can't be sure.
 * `shopCount` is how many shops we know of, also ones nobody has logged at.
 */
export async function loadChain(shop) {
  const chain =
    shop?.type === 'packaged_brand'
      ? getChainOfBrand(shop.name)
      : getPossibleChain(shop?.name) || (await findUncheckedChain(shop))
  if (!chain) return null
  // The longest word finds every spelling, since punctuation differs ("Ben&Jerry’s")
  const word = chain.names[0]
    .split(/[^\p{L}\p{N}]+/u)
    .sort((a, b) => b.length - a.length)[0]
  // Accented letters are matched as any letter
  const pattern = `%${word.replace(/[^\x20-\x7e]/g, '_')}%`
  const [{ data, error }, listedCount] = await Promise.all([
    fetchAllRows(() =>
      supabase.from('makers').select('*').ilike('name', pattern).order('id')
    ),
    countChainListings(chain.id).catch(() => 0),
  ])
  if (error || !Array.isArray(data)) return null

  // A shop nobody has logged at isn't saved, so it's checked along with the others
  const isSaved = data.some((maker) => maker.id === shop.id)
  const members = await keepChainMembers(chain, isSaved ? data : [...data, shop])
  const isMember = members.some((maker) => (isSaved ? maker.id === shop.id : maker === shop))
  if (!isMember) return null
  return {
    chain,
    members: members.filter((maker) => maker.id),
    shopCount: listedCount + CHECKED_SHOPS.filter((listed) => listed.chain === chain.id).length,
  }
}

// One shop can have two pins this far apart, see isLikelySameShop
const NEARBY_METERS = 1000

/**
 * Every shop we know of in a chain that isn't among its saved `members`, in the same
 * format but without an id, since nobody has logged there: { data, regions, error }.
 * `regions` has the states of the saved ones by id, which aren't saved with them.
 */
export async function loadUnsavedChainShops({ chain, members }) {
  const { data: listings, error } = await loadChainListings(chain.id)
  if (error) return { data: null, regions: {}, error }
  const saved = members.filter((maker) => hasValidCoords(maker.lat, maker.lng))
  const data = []
  const regions = {}
  for (const listing of [
    ...CHECKED_SHOPS.filter((listed) => listed.chain === chain.id),
    ...listings,
  ]) {
    const { id, name, address, city, state, country, lat, lng } = listing
    const same = saved.filter(
      (maker) =>
        distanceMeters(maker.lat, maker.lng, lat, lng) < NEARBY_METERS &&
        isLikelySameShop(maker, listing)
    )
    for (const maker of same) regions[maker.id] = state
    if (same.length > 0) continue
    data.push({
      listingId: id || address,
      name,
      type: 'parlor',
      address,
      city,
      region: state || '',
      country: country || '',
      lat,
      lng,
    })
  }
  return { data, regions, error: null }
}
