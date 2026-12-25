import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllByIds, fetchAllRows } from '../lib/fetchAll'
import { X, Loader2 } from 'lucide-react'
import { PersonRow } from './PersonRow'
import ScooperIcon from './ScooperIcon'
import { leaveSmoothly } from '../lib/leaveSmoothly'

export default function ScoopReactionsModal({
  checkInId,
  scoopTitle = 'this scoop',
  onClose,
  onSelectUser,
}) {
  const [reactors, setReactors] = useState([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')

  useEffect(() => {
    if (!checkInId) return
    let active = true
    setLoading(true)
    setErrorMsg('')

    async function loadReactors() {
      const { data: reactionRows, error: reactionError } = await fetchAllRows(() =>
        supabase
          .from('reactions')
          .select('user_id, created_at')
          .eq('checkin_id', checkInId)
          .order('created_at', { ascending: false })
          .order('id')
      )

      if (!active) return

      if (reactionError) {
        setErrorMsg(reactionError.message || 'Could not load Scoop! reactions.')
        setReactors([])
        setLoading(false)
        return
      }

      const uniqueUserIds = []
      const seen = new Set()
      for (const row of reactionRows || []) {
        if (row.user_id && !seen.has(row.user_id)) {
          seen.add(row.user_id)
          uniqueUserIds.push(row.user_id)
        }
      }

      if (uniqueUserIds.length === 0) {
        setReactors([])
        setLoading(false)
        return
      }

      const { data: profileRows, error: profileError } = await fetchAllByIds(uniqueUserIds, (ids) =>
        supabase
          .from('profiles')
          .select('id, display_name, username, avatar_url')
          .in('id', ids)
          .order('id')
      )

      if (!active) return

      if (profileError) {
        setErrorMsg(profileError.message || 'Could not load scooper profiles.')
        setReactors([])
        setLoading(false)
        return
      }

      const profileById = new Map((profileRows || []).map((p) => [p.id, p]))
      const resolved = uniqueUserIds.map((uid) => {
        const p = profileById.get(uid)
        return {
          id: uid,
          displayName: p?.display_name || '',
          username: p?.username || '',
          avatarUrl: p?.avatar_url || '',
        }
      })

      setReactors(resolved)
      setLoading(false)
    }

    loadReactors()
    return () => {
      active = false
    }
  }, [checkInId])

  return (
    <div
      ref={leaveSmoothly}
      className="sheet-backdrop fixed inset-0 z-[1300] isolate bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        e.stopPropagation()
        onClose()
      }}
    >
      <div
        className="relative z-10 bg-white w-full max-w-md max-h-[80vh] flex flex-col rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="sheet-title flex items-center gap-1.5">
              <ScooperIcon className="w-5 h-5 text-pink-600 shrink-0" />
              <span>Scoop&apos;d By</span>
            </h3>
            <p className="mt-0.5 text-[13px] text-muted truncate">{scoopTitle}</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="sheet-close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-3 overflow-y-auto flex-1">
          {loading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-sm text-muted">
              <Loader2 className="w-4 h-4 animate-spin text-pink-500" />
              <span>Loading scoopers...</span>
            </div>
          ) : errorMsg ? (
            <p className="py-6 text-center text-sm text-red-600">{errorMsg}</p>
          ) : reactors.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted">
              No &ldquo;Scoop!&rdquo; reactions on this post yet.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {reactors.map((person) => (
                <PersonRow
                  key={person.id}
                  person={{
                    username: person.username,
                    display_name: person.displayName,
                    avatar_url: person.avatarUrl,
                  }}
                  onSelect={() => {
                    onClose()
                    if (onSelectUser) onSelectUser(person.id)
                  }}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}