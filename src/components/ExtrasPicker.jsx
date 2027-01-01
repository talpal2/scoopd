import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { EXTRA_GROUPS } from '../constants/iceCreamOptions'
import {
  addTypedExtra,
  getExtraLabel,
  getGroupExtras,
  hasExtra,
  toggleExtra,
} from '../lib/extras'
import CardDialog from './CardDialog'

/**
 * Toppings, mix-ins and dips, for Log and Edit: one button that opens a card with all of them.
 * Picking is saved in the form right away, so closing the card any way keeps what was picked.
 */
export default function ExtrasPicker({ extras, onChange }) {
  const [open, setOpen] = useState(false)

  return (
    <div>
      <p className="field-label mb-1.5">
        Extras <span className="font-normal text-muted">(optional)</span>
      </p>
      {extras.length === 0 ? (
        <button type="button" onClick={() => setOpen(true)} className="btn-soft w-full">
          <Plus className="h-4 w-4" /> Toppings, mix-ins or dipped
        </button>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {extras.map((extra) => (
            <button
              key={`${extra.kind}-${extra.name}`}
              type="button"
              aria-label={`Remove ${getExtraLabel(extra)}`}
              onClick={() => onChange(toggleExtra(extras, extra))}
              className="chip chip-on max-w-full"
            >
              <span className="truncate">{getExtraLabel(extra)}</span>
              <X className="h-3.5 w-3.5 shrink-0" />
            </button>
          ))}
          <button type="button" onClick={() => setOpen(true)} className="chip text-berry">
            <Plus className="h-4 w-4" /> Add more
          </button>
        </div>
      )}
      {open && (
        <ExtrasCard extras={extras} onChange={onChange} onClose={() => setOpen(false)} />
      )}
    </div>
  )
}

function ExtrasCard({ extras, onChange, onClose }) {
  const [typingIn, setTypingIn] = useState(null) // The group whose "Add your own" box is open
  const [typed, setTyped] = useState('')

  function addTyped() {
    if (typingIn) onChange(addTypedExtra(extras, typingIn, typed))
    setTyped('')
  }

  function openBox(kind) {
    addTyped()
    setTypingIn(kind)
  }

  // Includes one still in the box, typed but never added
  function close() {
    addTyped()
    onClose()
  }

  return (
    <CardDialog title="Any extras?" onClose={close}>
      {EXTRA_GROUPS.map((group) => (
        <div key={group.kind} role="group" aria-label={group.label}>
          <p className="mb-1.5 text-[13px] text-muted">{group.label}</p>
          <div className="flex flex-wrap gap-1.5">
            {getGroupExtras(group, extras).map((extra) => {
              const active = hasExtra(extras, extra)
              return (
                <button
                  key={extra.name}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChange(toggleExtra(extras, extra))}
                  className={`chip max-w-full ${active ? 'chip-on' : ''}`}
                >
                  <span className="truncate">{getExtraLabel(extra)}</span>
                </button>
              )
            })}
            {typingIn === group.kind ? (
              <div className="relative w-full">
                <input
                  type="text"
                  autoFocus
                  maxLength={40}
                  autoCapitalize="none"
                  placeholder="Add your own"
                  aria-label={`Add your own to ${group.label}`}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    addTyped()
                  }}
                  className="field pr-20"
                />
                <button
                  type="button"
                  aria-label={`Add to ${group.label}`}
                  disabled={!typed.trim()}
                  // Keeps the phone's keyboard up, to type another one
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={addTyped}
                  className="btn-soft absolute right-1 top-1 h-9 px-4 text-sm"
                >
                  Add
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openBox(group.kind)}
                className="chip bg-white text-berry ring-1 ring-inset ring-pink-200"
              >
                <Plus className="h-4 w-4" /> Add your own
              </button>
            )}
          </div>
        </div>
      ))}
      {/* Stays in view when the list is taller than the phone */}
      <div className="sticky -bottom-5 -mx-5 -mb-5 bg-white px-5 pb-5 pt-2">
        <button type="button" onClick={close} className="btn-primary w-full">
          Done
        </button>
      </div>
    </CardDialog>
  )
}
