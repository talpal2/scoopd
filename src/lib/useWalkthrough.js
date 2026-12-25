import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

// Accounts made before the walkthrough existed never see it on their own.
const NEW_MEMBER_SINCE = Date.parse('2026-12-23T04:00:00Z')

const TOUR_SEEN = 'walkthrough_tour_seen_at'
const CHECKLIST_CLOSED = 'walkthrough_checklist_closed_at'
const NAME_SAVED = 'walkthrough_name_saved_at'
const KEYS = [TOUR_SEEN, CHECKLIST_CLOSED, NAME_SAVED]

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

  return {
    // Whether it is known yet if the welcome message should show
    settled: Boolean(userId) && (!isNewMember || ready),
    showWelcome: ready && !tourSeen,
    showChecklist: ready && tourSeen && !state.marks[CHECKLIST_CLOSED],
    nameSaved: ready && Boolean(state.marks[NAME_SAVED]),
    markTourSeen: useCallback(() => mark(TOUR_SEEN), [mark]),
    closeChecklist: useCallback(() => mark(CHECKLIST_CLOSED), [mark]),
    markNameSaved: useCallback(() => mark(NAME_SAVED), [mark]),
  }
}
