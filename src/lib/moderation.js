import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from './supabase'

// Reporting, blocking and deleting. What each person may do is decided by the database
// (scripts/moderation/setup.sql); hiding a button here is only to keep screens simple.

const ModerationContext = createContext({ isAdmin: false, onMemberGone: () => {} })
export const ModerationProvider = ModerationContext.Provider

/** `isAdmin`, and `onMemberGone(id)` for after someone was blocked or their account deleted. */
export const useModeration = () => useContext(ModerationContext)

/** Whether you're an admin. False until the database has said so. */
export function useIsAdmin(userId) {
  const [adminId, setAdminId] = useState(null)
  useEffect(() => {
    if (!userId) return
    let active = true
    supabase.rpc('is_admin').then(({ data }) => {
      if (active) setAdminId(data === true ? userId : null)
    })
    return () => {
      active = false
    }
  }, [userId])
  return Boolean(userId) && adminId === userId
}

const ALREADY_THERE = '23505'

/** Reports a scoop or a comment. `about` is `{ checkInId }` or `{ commentId }`. */
export async function reportContent({ checkInId, commentId }, note) {
  const { error } = await supabase.from('reports').insert(
    commentId
      ? { kind: 'Reported comment', comment_id: commentId, note }
      : { kind: 'Reported scoop', checkin_id: checkInId, note }
  )
  // Reporting the same thing twice is fine: the first one is still waiting
  if (error && error.code !== ALREADY_THERE) throw error
}

export async function blockMember(memberId) {
  const { error } = await supabase.from('blocks').insert({ blocked_id: memberId })
  if (error && error.code !== ALREADY_THERE) throw error
}

export async function unblockMember(memberId) {
  const { error } = await supabase.from('blocks').delete().eq('blocked_id', memberId)
  if (error) throw error
}

async function ask(name, args) {
  const { data, error } = await supabase.rpc(name, args)
  if (error) throw error
  return data
}

export const loadBlockedMembers = () => ask('my_blocked_members')

/** Admins only: reported scoops and comments that still need a decision, newest first. */
export const loadReportedContent = () => ask('admin_reports')
export const keepReported = (reportId) => ask('admin_keep_reported', { report_id: reportId })

// These go through supabase/functions/moderate, which deletes the photos too
async function moderate(action, id) {
  const { error } = await supabase.functions.invoke('moderate', { body: { action, id } })
  if (error) throw error
}

export const removeReported = (reportId) => moderate('remove-reported', reportId)
/** Your own account, or anyone's if you're an admin. */
export const deleteAccount = (memberId) => moderate('delete-account', memberId)

/** Forgets what this device remembers about a deleted account, such as its badges and choices. */
export function deleteDeviceMemory(userId) {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.includes(userId)) window.localStorage.removeItem(key)
    }
  } catch {
    // Storage is off, so nothing was remembered
  }
}

/** One card per scoop or comment, however many people reported it. */
export function groupReports(reports) {
  const groups = new Map()
  for (const report of reports) {
    const key = report.comment_id || report.checkin_id
    if (!groups.has(key)) groups.set(key, { ...report, reports: [] })
    groups.get(key).reports.push(report)
  }
  return [...groups.values()]
}
