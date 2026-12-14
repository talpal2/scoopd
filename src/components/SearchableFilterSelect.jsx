import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'

export default function SearchableFilterSelect({ label, allLabel, options, value, onChange }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const containerRef = useRef(null)

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
        setQuery('')
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const filteredOptions = options.filter((opt) =>
    opt.toLowerCase().includes(query.trim().toLowerCase())
  )

  const displayValue = value === 'all' ? '' : value

  return (
    <div ref={containerRef} className="relative">
      <label className="block text-[10px] font-bold uppercase tracking-wide text-gray-500 mb-1">
        {label}
      </label>
      <div className="relative">
        <input
          type="text"
          value={open ? query : displayValue}
          placeholder={allLabel}
          onFocus={() => {
            setOpen(true)
            setQuery('')
          }}
          onChange={(e) => {
            setQuery(e.target.value)
            if (!open) setOpen(true)
          }}
          className={`w-full pl-2.5 pr-12 py-1.5 rounded-lg border bg-white text-xs focus:outline-none focus:ring-2 focus:ring-pink-400 ${
            value !== 'all'
              ? 'border-pink-300 font-semibold text-gray-900'
              : 'border-gray-200 text-gray-700'
          }`}
        />
        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
          {value !== 'all' && (
            <button
              type="button"
              title="Clear filter"
              onClick={() => {
                onChange('all')
                setQuery('')
                setOpen(false)
              }}
              className="p-0.5 text-gray-400 hover:text-gray-600"
            >
              <X className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onClick={() => {
              setOpen((prev) => !prev)
              setQuery('')
            }}
            className="p-0.5 text-gray-400 hover:text-gray-600"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {open && (
        <ul className="absolute z-20 mt-1 w-full max-h-44 overflow-y-auto rounded-xl border border-pink-100 bg-white shadow-lg py-1 text-xs">
          <li>
            <button
              type="button"
              onClick={() => {
                onChange('all')
                setQuery('')
                setOpen(false)
              }}
              className={`w-full text-left px-3 py-1.5 hover:bg-pink-50 flex items-center justify-between ${
                value === 'all' ? 'font-bold text-pink-600 bg-pink-50/60' : 'text-gray-600'
              }`}
            >
              <span>{allLabel}</span>
              {value === 'all' && <Check className="w-3 h-3" />}
            </button>
          </li>

          {filteredOptions.length === 0 ? (
            <li className="px-3 py-2 text-[11px] text-gray-400">No matches</li>
          ) : (
            filteredOptions.map((opt) => (
              <li key={opt}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(opt)
                    setQuery('')
                    setOpen(false)
                  }}
                  className={`w-full text-left px-3 py-1.5 hover:bg-pink-50 flex items-center justify-between ${
                    value === opt ? 'font-bold text-pink-600 bg-pink-50/60' : 'text-gray-800'
                  }`}
                >
                  <span className="truncate">{opt}</span>
                  {value === opt && <Check className="w-3 h-3 shrink-0" />}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}