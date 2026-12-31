// The ".js" is needed: scripts/shop-list runs this file outside the app
import { SHOP_CHAINS } from '../constants/shopChains.js'

/** "Häagen-Dazs®" is "haagen dazs". */
export function toPlainText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’`]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** "Häagen-Dazs Ice Cream Shop" is "haagen dazs", and "Jeni's" is "jenis". */
function toChainKey(name) {
  const plain = toPlainText(name)
  const short = plain
    .replace(/\b(ice ?creams?|gelato|creamery|frozen yogurt|shops?|shoppe)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return short || plain
}

const CHAINS = SHOP_CHAINS.map((chain) => ({ ...chain, keys: chain.names.map(toChainKey) }))

/** The chain a shop could belong to going by its name. A name alone never proves it. */
export function getPossibleChain(name) {
  const key = toChainKey(name)
  return (
    CHAINS.find((chain) => chain.keys.some((k) => key === k || key.startsWith(`${k} `))) || null
  )
}

/** The chain whose store-bought pints have this name, or null. */
export function getChainOfBrand(name) {
  const key = toChainKey(name)
  return CHAINS.find((chain) => chain.soldInStores && chain.keys.includes(key)) || null
}

function isOnSite(url, sites) {
  const address = String(url || '').trim()
  if (!address) return false
  try {
    const { hostname } = new URL(address.includes('://') ? address : `https://${address}`)
    return sites.some((site) => hostname === site || hostname.endsWith(`.${site}`))
  } catch {
    return false
  }
}

/** For the US list: the chain's id if the name and the listing's website both match, or ''. */
export function findListedChain({ name, websites }) {
  const chain = getPossibleChain(name)
  return chain && (websites || []).some((url) => isOnSite(url, chain.sites)) ? chain.id : ''
}

/**
 * A chain the monthly update found by itself, from what it saved with each shop
 * ("abbottscustard.com|Abbott's"), or null for one of our checked chains.
 */
export function parseFoundChain(id) {
  const [site, name] = String(id || '').split('|')
  return site && name ? { id, name, names: [name], isFound: true } : null
}
