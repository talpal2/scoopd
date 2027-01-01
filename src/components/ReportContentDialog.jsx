import { useState } from 'react'
import CardDialog from './CardDialog'
import { reportContent } from '../lib/moderation'

const OTHER = 'Something else'
const REASONS = ['Mean or bullying', 'Spam or fake', 'Sexual or violent', OTHER]
// With the reason in front, it has to fit the 1,000 characters a report can hold
const MAX_DETAILS = 900

/** Reports a scoop or a comment to the admins. Nothing is removed until one of them decides. */
export default function ReportContentDialog({ checkInId, commentId, name, onBlock, onClose }) {
  const [reason, setReason] = useState('')
  const [details, setDetails] = useState('')
  const [status, setStatus] = useState('') // '' | 'sending' | 'sent' | 'failed'
  const thing = commentId ? 'comment' : 'scoop'

  async function send() {
    setStatus('sending')
    try {
      await reportContent(
        { checkInId, commentId },
        [reason, details.trim()].filter(Boolean).join(': ')
      )
      setStatus('sent')
    } catch {
      setStatus('failed')
    }
  }

  if (status === 'sent') {
    return (
      <CardDialog title="Thank you!" onClose={onClose}>
        <p className="text-[15px] leading-snug text-ink">
          We’ll take a look at this {thing}. {name} isn’t told who reported it.
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={onBlock} className="btn-soft flex-1">
            Block them
          </button>
          <button type="button" onClick={onClose} className="btn-primary flex-1">
            Done
          </button>
        </div>
      </CardDialog>
    )
  }

  return (
    <CardDialog
      title={`What’s wrong with this ${thing}?`}
      onClose={status === 'sending' ? () => {} : onClose}
    >
      <div className="flex flex-wrap gap-2">
        {REASONS.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={reason === option}
            onClick={() => setReason(option)}
            className={`chip ${reason === option ? 'chip-on' : ''}`}
          >
            {option}
          </button>
        ))}
      </div>
      <textarea
        rows={3}
        maxLength={MAX_DETAILS}
        aria-label="Details"
        value={details}
        onChange={(e) => setDetails(e.target.value)}
        placeholder={reason === OTHER ? 'Tell us more' : 'Anything to add? (optional)'}
        className="field"
      />
      {status === 'failed' && (
        <p role="alert" className="notice-error">
          That didn’t send. Check your connection and try again.
        </p>
      )}
      <button
        type="button"
        disabled={status === 'sending' || !reason || (reason === OTHER && !details.trim())}
        onClick={send}
        className="btn-primary h-12 w-full text-base"
      >
        {status === 'sending' ? 'Sending...' : 'Send report'}
      </button>
    </CardDialog>
  )
}
