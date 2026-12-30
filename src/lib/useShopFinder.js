import { useEffect, useMemo, useState } from 'react'
import { filterCatalogAgainstMakers, findCatalogBrandMatches } from './brandMatching'
import { HOMEMADE_MAKER_NAME } from './checkInPlace'
import { fetchAllRows } from './fetchAll'
import { searchMakers, useShopSearch } from './shopSearch'
import { supabase } from './supabase'

const MAX_RESULTS = 12
const MAX_BRANDS = 3
const NO_MAKERS = []
const getKindLabel = (type) => (type === 'packaged_brand' ? 'Brand' : 'Shop')

/**
 * Finds any shop by name, logged or not: the search in the Shops tab and on the Want to Scoop
 * list. Results are like rows of `makers`, without an `id` if nobody has logged there.
 * Saved shops load once `active`. `withBrands` adds store-bought brands, and `near`
 * sorts around that place instead of around the person.
 */
export function useShopFinder({ userId, query, active, withBrands = false, near = null }) {
  const [makers, setMakers] = useState(null)

  useEffect(() => {
    if (!active) return undefined
    let current = true
    fetchAllRows(() => supabase.from('makers').select('*').order('name').order('id')).then(
      ({ data }) => {
        if (!current) return
        setMakers(
          (data || []).filter(
            (maker) =>
              maker.name.trim().toLowerCase() !== HOMEMADE_MAKER_NAME.toLowerCase() &&
              (withBrands || maker.type !== 'packaged_brand')
          )
        )
      }
    )
    return () => {
      current = false
    }
  }, [active, withBrands])

  const text = query.trim()
  const known = makers || NO_MAKERS
  const savedShops = useMemo(
    () => (text ? searchMakers(known, text, getKindLabel) : NO_MAKERS),
    [known, text]
  )
  const { shops, loadingMap } = useShopSearch({
    userId,
    query,
    savedShops,
    makers: known,
    // Saved shops first, so one that's already logged keeps its scoops
    isOpen: Boolean(makers) && Boolean(text),
    searchingMap: true,
    near,
  })
  const brands = useMemo(
    () =>
      withBrands && text && makers
        ? findCatalogBrandMatches(text, filterCatalogAgainstMakers(undefined, makers), MAX_BRANDS)
        : [],
    [makers, text, withBrands]
  )
  const results = [
    ...shops.slice(0, MAX_RESULTS),
    ...brands.map((brand) => ({ name: brand.name, type: 'packaged_brand' })),
  ].map(({ isMapSpot, id, ...shop }) => ({ ...shop, id: isMapSpot ? null : id }))

  return { results, loading: !makers || loadingMap }
}
