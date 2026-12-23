import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchAllByIds, fetchAllRows } from '../lib/fetchAll'
import { X, Loader2 } from 'lucide-react'
import ScooperIcon from './ScooperIcon'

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
      className="fixed inset-0 z-[1300] isolate bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        e.stopPropagation()
        onClose()
      }}
    >
      <div
        className="relative z-10 bg-white w-full max-w-md max-h-[80vh] flex flex-col rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-gray-100">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-gray-900 flex items-center gap-1.5">
              <ScooperIcon className="w-5 h-5 text-pink-600 shrink-0" />
              <span>Scoop&apos;d By</span>
            </h3>
            <p className="text-[11px] text-gray-500 truncate">{scoopTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-3 overflow-y-auto flex-1 space-y-2">
          {loading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-gray-500">
              <Loader2 className="w-4 h-4 animate-spin text-pink-500" />
              <span>Loading scoopers...</span>
            </div>
          ) : errorMsg ? (
            <p className="py-6 text-center text-xs text-red-600">{errorMsg}</p>
          ) : reactors.length === 0 ? (
            <p className="py-8 text-center text-xs text-gray-400">
              No &ldquo;Scoop!&rdquo; reactions on this post yet.
            </p>
          ) : (
            reactors.map((person) => {
              const title =
                person.displayName || (person.username ? `@${person.username}` : 'Scooper')
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => {
                    onClose()
                    if (onSelectUser) onSelectUser(person.id)
                  }}
                  className="w-full text-left p-2.5 rounded-2xl border border-pink-100/80 bg-pink-50/20 hover:bg-pink-50/70 transition flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {person.avatarUrl ? (
                      <img
                        src={person.avatarUrl}
                        alt={title}
                        className="w-10 h-10 rounded-xl object-cover border border-pink-200 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-xl bg-pink-100 text-pink-600 font-extrabold text-sm flex items-center justify-center shrink-0">
                        {title[0].toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-gray-900 truncate">{title}</p>
                      {person.username && (
                        <p className="text-[11px] text-gray-500 truncate">@{person.username}</p>
                      )}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-pink-100 text-pink-700 text-[11px] font-bold shrink-0">
                    <ScooperIcon className="w-3.5 h-3.5" />
                    Scoop!
                  </span>
                </button>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}