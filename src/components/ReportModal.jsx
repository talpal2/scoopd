import { useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { formatStoreAddress } from '../lib/checkInPlace'
import { supabase } from '../lib/supabase'
import { leaveSmoothly } from '../lib/leaveSmoothly'

const SHOP_KINDS = [
  { id: 'closed', label: 'It closed' },
  { id: 'renamed', label: 'It has a new name' },
  { id: 'wrong_address', label: 'Wrong address' },
  { id: 'duplicate', label: 'Listed twice' },
  { id: 'other_shop', label: 'Something else' },
]
const APP_KINDS = [
  { id: 'bug', label: 'Something is broken' },
  { id: 'idea', label: 'I have an idea' },
]
const NOTE_HINTS = {
  renamed: 'What is it called now?',
  wrong_address: 'What is the right address?',
  bug: 'What happened, and on which screen?',
  idea: 'What would make Scoop’d better?',
}
// Without a note, these say too little to act on
const NEEDS_NOTE = new Set(['renamed', 'wrong_address', 'other_shop', 'bug', 'idea'])
const MAX_NOTE = 1000

/**
 * Sends a report about a `shop`, or about the app without one, to the `reports`
 * table. Members can't read reports, and a report never changes a shop by itself.
 */
export default function ReportModal({ shop = null, onClose }) {
  const [kind, setKind] = useState('')
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const kinds = shop ? SHOP_KINDS : APP_KINDS
  const address = shop ? formatStoreAddress(shop) : ''
  const needsNote = NEEDS_NOTE.has(kind)

  async function send() {
    setSending(true)
    setErrorMsg('')
    const { error } = await supabase.from('reports').insert({
      kind,
      note: note.trim() || null,
      shop_name: shop?.name?.slice(0, 200) || null,
      shop_address: address.slice(0, 400) || null,
    })
    setSending(false)
    if (error) setErrorMsg('That didn’t send. Check your connection and try again.')
    else setSent(true)
  }

  // Outside the page's own markup, because it can open from inside the Log form.
  // Clicks would still reach the sheet underneath, so they stop here.
  return createPortal(
    <div
      onClick={(e) => {
        e.stopPropagation()
        if (!sending) onClose()
      }}
      ref={leaveSmoothly}
      className="sheet-backdrop fixed inset-0 z-[1300] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={shop ? 'Report a shop' : 'Send feedback'}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="sheet-title">
              {shop ? 'What’s wrong with this shop?' : 'Report a bug or suggest something'}
            </h2>
            {shop && (
              <p className="mt-0.5 text-[13px] text-muted">
                {[shop.name, address].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="sheet-close">
            <X className="h-5 w-5" />
          </button>
        </div>

        {sent ? (
          <>
            <p className="notice-success">
              {shop
                ? 'Thank you! We’ll check it and fix the shop.'
                : 'Thank you! We’ll take a look.'}
            </p>
            <button type="button" onClick={onClose} className="btn-primary h-12 w-full text-base">
              Done
            </button>
          </>
        ) : (
          <>
            <div className="flex flex-wrap gap-2">
              {kinds.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={kind === option.id}
                  onClick={() => setKind(option.id)}
                  className={`chip ${kind === option.id ? 'chip-on' : ''}`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              maxLength={MAX_NOTE}
              aria-label="Details"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                NOTE_HINTS[kind] || (needsNote || !shop ? 'Tell us more' : 'Anything to add? (optional)')
              }
              className="field"
            />
            {errorMsg && <p className="notice-error">{errorMsg}</p>}
            <button
              type="button"
              disabled={sending || !kind || (needsNote && !note.trim())}
              onClick={send}
              className="btn-primary h-12 w-full text-base"
            >
              {sending ? 'Sending...' : 'Send'}
            </button>
          </>
        )}
      </div>
    </div>,
    document.body
  )
}

/** The small link that reports a shop. */
export function ReportShopLink({ shop }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          setOpen(true)
        }}
        className="py-1 text-[13px] text-muted underline underline-offset-2 hover:text-ink"
      >
        Something wrong with this shop?
      </button>
      {open && <ReportModal shop={shop} onClose={() => setOpen(false)} />}
    </>
  )
}
