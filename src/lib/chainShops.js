import { CHECKED_SHOPS } from '../constants/shopChains'
import { fetchAllRows } from './fetchAll'
import { hasValidCoords } from './geoDistance'
import { isLikelySameShop } from './makerMatching'
import { getChainOfBrand, getPossibleChain } from './shopChains'
import { findChainListings } from './shopDirectory'
import { supabase } from './supabase'

/** The confirmed members of a chain among saved shops and brands. */
async function keepChainMembers(chain, makers) {
  const isBrand = (maker) => maker.type === 'packaged_brand'
  const shops = makers.filter(
    (maker) =>
      !isBrand(maker) &&
      hasValidCoords(maker.lat, maker.lng) &&
      getPossibleChain(maker.name)?.id === chain.id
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

/**
 * The chain a shop or brand is part of, with every saved shop and brand of that chain:
 * { chain, members }, or null when it isn't in one or we can't be sure.
 */
export async function loadChain(shop) {
  const chain =
    shop?.type === 'packaged_brand' ? getChainOfBrand(shop.name) : getPossibleChain(shop?.name)
  if (!chain) return null
  // The longest word finds every spelling, since punctuation differs ("Ben&Jerry’s")
  const word = chain.names[0]
    .split(/[^\p{L}\p{N}]+/u)
    .sort((a, b) => b.length - a.length)[0]
  // Accented letters are matched as any letter
  const pattern = `%${word.replace(/[^\x20-\x7e]/g, '_')}%`
  const { data, error } = await fetchAllRows(() =>
    supabase.from('makers').select('*').ilike('name', pattern).order('id')
  )
  if (error || !Array.isArray(data)) return null

  // A shop nobody has logged at isn't saved, so it's checked along with the others
  const isSaved = data.some((maker) => maker.id === shop.id)
  const members = await keepChainMembers(chain, isSaved ? data : [...data, shop])
  const isMember = members.some((maker) => (isSaved ? maker.id === shop.id : maker === shop))
  return isMember ? { chain, members: members.filter((maker) => maker.id) } : null
}
