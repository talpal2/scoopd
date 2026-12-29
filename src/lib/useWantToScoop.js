import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { fetchAllRows } from './fetchAll'
import { readSavedCopy, writeSavedCopy } from './savedCopy'
import { supabase } from './supabase'
import { buildWant, describeWant, describeWants, findWant, getScoopedWants } from './wantToScoop'

const COPY_NAME = 'want_to_scoop'
const FAILED = 'That didn’t work. Check your connection and try again.'
const COLUMNS = `
  id, user_id, maker_id, shop_name, shop_type, address, city, region, country, lat, lng,
  flavor_name, from_user_id, created_at,
  from_user:profiles!want_to_scoop_from_user_id_fkey (username, display_name)
`

/** Someone's list, newest first. Someone else's comes back empty while it's private. */
export function loadWants(userId) {
  return fetchAllRows(() =>
    supabase
      .from('want_to_scoop')
      .select(COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .order('id')
  )
}

const WantToScoopContext = createContext(null)
export const WantToScoopProvider = WantToScoopContext.Provider

/** Your own list, anywhere in the app: what `useWantToScoopList` returns. */
export const useWantToScoop = () => useContext(WantToScoopContext)

/** Loads your list once for the whole app. `App.jsx` shares it with `WantToScoopProvider`. */
export function useWantToScoopList(userId) {
  const [wants, setWants] = useState([])
  const [loaded, setLoaded] = useState(false)
  // { id, text, undo }: what just changed, shown by `WantToScoopNotice`
  const [notice, setNotice] = useState(null)
  const wantsRef = useRef([])
  const userIdRef = useRef(userId)

  const show = useCallback(
    (rows) => {
      wantsRef.current = rows
      setWants(rows)
      writeSavedCopy(userId, COPY_NAME, rows)
    },
    [userId]
  )

  const say = useCallback((text, undo = null) => {
    setNotice({ id: Date.now(), text, undo })
  }, [])
  const closeNotice = useCallback(() => setNotice(null), [])

  const reload = useCallback(async () => {
    if (!userId) return
    const { data, error } = await loadWants(userId)
    if (userIdRef.current !== userId || error || !data) return
    show(data)
    setLoaded(true)
  }, [userId, show])

  useEffect(() => {
    userIdRef.current = userId
    const saved = readSavedCopy(userId, COPY_NAME)
    wantsRef.current = Array.isArray(saved) ? saved : []
    setWants(wantsRef.current)
    setLoaded(Array.isArray(saved))
    setNotice(null)
    void reload()
  }, [userId, reload])

  /** Saves rows. Gives back what was added, or null if it failed. */
  const insert = useCallback(
    async (rows) => {
      const { data, error } = await supabase
        .from('want_to_scoop')
        .insert(rows.map((row) => ({ ...row, user_id: userId })))
        .select(COLUMNS)
      if (error) {
        // Probably already added on another device
        void reload()
        say(error.code === '23505' ? 'That’s already on your list' : FAILED)
        return null
      }
      show([...data, ...wantsRef.current])
      return data
    },
    [userId, reload, say, show]
  )

  const drop = useCallback(
    async (rows) => {
      const ids = rows.map((row) => row.id)
      const { error } = await supabase.from('want_to_scoop').delete().in('id', ids)
      if (error) {
        say(FAILED)
        return false
      }
      show(wantsRef.current.filter((want) => !ids.includes(want.id)))
      return true
    },
    [say, show]
  )

  const putBack = useCallback(
    // `from_user` is looked up, not saved
    (rows) => insert(rows.map(({ from_user: _person, ...row }) => row)),
    [insert]
  )

  /**
   * Adds flavors at a shop, or the shop itself without any. A null among the names is the
   * shop itself, to save it along with flavors. True if they're on the list.
   */
  const add = useCallback(
    async (shop, flavorNames = [], fromUserId = null) => {
      const names = flavorNames.length > 0 ? flavorNames : [null]
      const rows = names
        .filter((name) => !findWant(wantsRef.current, shop, name))
        .map((name) => buildWant(shop, name, fromUserId))
      if (rows.length === 0) return true
      const added = await insert(rows)
      if (!added) return false
      say(`${describeWants(added)} ${added.length === 1 ? 'is' : 'are'} on your Want to Scoop list`, () =>
        drop(added)
      )
      return true
    },
    [insert, drop, say]
  )

  const remove = useCallback(
    async (want) => {
      if (await drop([want])) {
        say(`${describeWant(want)} is off your Want to Scoop list`, () => putBack([want]))
      }
    },
    [drop, putBack, say]
  )

  /** Takes off what a scoop that was just logged or edited covers. */
  const removeScooped = useCallback(
    async (scoop) => {
      const had = getScoopedWants(wantsRef.current, scoop)
      if (had.length === 0 || !(await drop(had))) return
      const what = had.length === 1 ? `${describeWant(had[0])} is` : `${had.length} things are`
      say(`You had it! ${what} off your Want to Scoop list`, () => putBack(had))
    },
    [drop, putBack, say]
  )

  return useMemo(
    () => ({ userId, wants, loaded, notice, closeNotice, reload, add, remove, removeScooped }),
    [userId, wants, loaded, notice, closeNotice, reload, add, remove, removeScooped]
  )
}
