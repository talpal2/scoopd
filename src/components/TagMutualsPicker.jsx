import { useEffect, useMemo, useState } from 'react'
import { fetchMutualFollowProfiles } from '../lib/checkinTags'
import { Search, UserPlus, X, Check } from 'lucide-react'

export default function TagMutualsPicker({
  userId,
  selectedIds = [],
  onChange,
}) {
  const [mutuals, setMutuals] = useState([])
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!userId) return
    let active = true
    setLoading(true)
    fetchMutualFollowProfiles(userId)
      .then((rows) => {
        if (active) setMutuals(rows)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [userId])

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const selectedProfiles = useMemo(
    () => mutuals.filter((m) => selectedSet.has(m.id)),
    [mutuals, selectedSet]
  )

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return mutuals
    return mutuals.filter((m) =>
      `${m.username || ''} ${m.display_name || ''}`.toLowerCase().includes(q)
    )
  }, [mutuals, query])

  function toggleUser(id) {
    if (selectedSet.has(id)) {
      onChange(selectedIds.filter((x) => x !== id))
    } else {
      onChange([...selectedIds, id])
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-semibold text-gray-700 flex items-center gap-1.5">
          <UserPlus className="w-3.5 h-3.5 text-pink-500" />
          <span>Scoop&apos;d With (Mutuals Only)</span>
        </label>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="text-xs font-semibold text-pink-600 hover:underline"
        >
          {open ? 'Done' : 'Tag friends'}
        </button>
      </div>

      {selectedProfiles.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedProfiles.map((person) => (
            <span
              key={person.id}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-pink-50 border border-pink-200 text-xs font-bold text-pink-800"
            >
              <span>@{person.username}</span>
              <button
                type="button"
                onClick={() => toggleUser(person.id)}
                aria-label={`Remove @${person.username}`}
                className="hover:text-pink-950"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {open && (
        <div className="p-2.5 rounded-2xl border border-pink-200 bg-pink-50/40 space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search mutual followers..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-gray-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-pink-400"
            />
          </div>

          {loading ? (
            <p className="text-[11px] text-gray-500 px-1 py-1">Loading mutuals...</p>
          ) : filtered.length === 0 ? (
            <p className="text-[11px] text-gray-500 px-1 py-1">
              {mutuals.length === 0
                ? 'Only mutual follows can be tagged.'
                : 'No matching mutuals.'}
            </p>
          ) : (
            <div className="max-h-36 overflow-y-auto space-y-1">
              {filtered.map((person) => {
                const isSelected = selectedSet.has(person.id)
                return (
                  <button
                    key={person.id}
                    type="button"
                    onClick={() => toggleUser(person.id)}
                    className={`w-full px-2.5 py-1.5 rounded-xl text-left text-xs flex items-center justify-between transition ${
                      isSelected
                        ? 'bg-pink-500 text-white font-bold'
                        : 'bg-white text-gray-800 hover:bg-pink-50 border border-pink-100'
                    }`}
                  >
                    <span className="truncate">
                      @{person.username}
                      {person.display_name ? ` • ${person.display_name}` : ''}
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}