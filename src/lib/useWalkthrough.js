import { useCallback, useEffect, useState } from 'react'
import { isOnHomeScreen } from './homeScreen'
import { supabase } from './supabase'

// Accounts made before the walkthrough existed never see it on their own.
const NEW_MEMBER_SINCE = Date.parse('2026-12-23T04:00:00Z')

const TOUR_SEEN = 'walkthrough_tour_seen_at'
const CHECKLIST_CLOSED = 'walkthrough_checklist_closed_at'
const NAME_SAVED = 'walkthrough_name_saved_at'
const HOME_SCREEN_ADDED = 'walkthrough_home_screen_added_at'
const KEYS = [TOUR_SEEN, CHECKLIST_CLOSED, NAME_SAVED, HOME_SCREEN_ADDED]

const storageKey = (userId) => `scoopd_walkthrough_${userId}`

function readLocalMarks(userId) {
  try {
    return JSON.parse(window.localStorage.getItem(storageKey(userId))) || {}
  } catch {
    return {}
  }
}

function writeLocalMarks(userId, marks) {
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(marks))
  } catch {
    // Ignore storage quota errors
  }
}

function saveToAccount(marks) {
  // If this fails, the device's copy is sent again the next time the app opens
  return supabase.auth.updateUser({ data: marks }).catch(() => {})
}

/**
 * Remembers how far a new member got with the walkthrough. It is saved with
 * their login, so phone and computer agree, with a copy on the device in case
 * the account can't be reached.
 */
export function useWalkthrough(user) {
  const userId = user?.id
  const isNewMember = Date.parse(user?.created_at) >= NEW_MEMBER_SINCE
  const [state, setState] = useState({ userId: null, marks: {} })

  useEffect(() => {
    if (!userId || !isNewMember) return
    let active = true

    async function load() {
      const local = readLocalMarks(userId)
      // The saved session can be out of date, so ask for the account itself
      const { data, error } = await supabase.auth.getUser()
      if (!active) return

      const account = data?.user?.user_metadata || {}
      const marks = { ...local }
      const unsaved = {}
      for (const key of KEYS) {
        if (account[key]) marks[key] = account[key]
        else if (local[key]) unsaved[key] = local[key]
      }
      writeLocalMarks(userId, marks)
      // Keep anything marked while this was loading
      setState((prev) => ({
        userId,
        marks: prev.userId === userId ? { ...marks, ...prev.marks } : marks,
      }))
      if (!error && Object.keys(unsaved).length > 0) void saveToAccount(unsaved)
    }

    void load()
    return () => {
      active = false
    }
  }, [userId, isNewMember])

  const mark = useCallback(
    (key) => {
      if (!userId || !isNewMember) return
      const added = { [key]: new Date().toISOString() }
      writeLocalMarks(userId, { ...readLocalMarks(userId), ...added })
      setState((prev) => ({
        userId,
        marks: prev.userId === userId ? { ...prev.marks, ...added } : added,
      }))
      void saveToAccount(added)
    },
    [userId, isNewMember]
  )

  const ready = isNewMember && state.userId === userId
  const tourSeen = Boolean(state.marks[TOUR_SEEN])
  const showChecklist = ready && tourSeen && !state.marks[CHECKLIST_CLOSED]
  const homeScreenAdded = ready && Boolean(state.marks[HOME_SCREEN_ADDED])

  // Opening Scoop'd from its icon proves it was added. Remembering that ticks the
  // list in the phone's browser and on a computer too, which can't tell by themselves.
  useEffect(() => {
    if (showChecklist && !homeScreenAdded && isOnHomeScreen()) mark(HOME_SCREEN_ADDED)
  }, [showChecklist, homeScreenAdded, mark])

  return {
    // Whether it is known yet if the welcome message should show
    settled: Boolean(userId) && (!isNewMember || ready),
    showWelcome: ready && !tourSeen,
    showChecklist,
    nameSaved: ready && Boolean(state.marks[NAME_SAVED]),
    homeScreenAdded,
    markTourSeen: useCallback(() => mark(TOUR_SEEN), [mark]),
    closeChecklist: useCallback(() => mark(CHECKLIST_CLOSED), [mark]),
    markNameSaved: useCallback(() => mark(NAME_SAVED), [mark]),
    markHomeScreenAdded: useCallback(() => mark(HOME_SCREEN_ADDED), [mark]),
  }
}
