import { ChevronRight, X } from 'lucide-react'

const NAMES_SHOWN = 2
const EMOJIS_SHOWN = 3

/** "Sundae Regular, Cone Voyage and 2 more" */
function listNames(names) {
  const shown = names.length > NAMES_SHOWN + 1 ? names.slice(0, NAMES_SHOWN) : names
  const last = shown.length < names.length ? `${names.length - shown.length} more` : shown.at(-1)
  const rest = shown.length < names.length ? shown : shown.slice(0, -1)
  return `${rest.join(', ')} and ${last}`
}

/** Shows when you earn badges: one pop-up however many there are. Tapping it opens Award Badges. */
export default function NewBadgesBanner({ badges, onOpen, onClose }) {
  if (badges.length === 0) return null
  const isOne = badges.length === 1

  return (
    <div className="flex items-center rounded-2xl border border-amber-300 bg-gradient-to-r from-amber-50 via-pink-50 to-white shadow-sm">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 py-3.5 pl-3.5 text-left"
      >
        <span aria-hidden="true" className="flex shrink-0">
          {badges.slice(0, EMOJIS_SHOWN).map((badge, idx) => (
            <span
              key={badge.unlockKey}
              className={`flex h-10 w-10 items-center justify-center rounded-full border border-amber-200 bg-white text-xl ${
                idx > 0 ? '-ml-5' : ''
              }`}
            >
              {badge.emoji}
            </span>
          ))}
        </span>
        <span className="min-w-0 flex-1 leading-snug">
          <span className="block text-[13px] font-bold text-berry">
            {isOne ? 'New badge unlocked' : `${badges.length} new badges unlocked`}
          </span>
          {isOne ? (
            <>
              <span className="block text-[15px] font-semibold text-ink">{badges[0].name}</span>
              <span className="block text-[13px] text-muted">{badges[0].description}</span>
            </>
          ) : (
            <span className="block text-[13px] text-ink">
              {listNames(badges.map((badge) => badge.name))}
            </span>
          )}
        </span>
        <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
      </button>
      <button
        type="button"
        aria-label="Dismiss new badges"
        onClick={onClose}
        className="shrink-0 self-stretch px-3.5 text-muted transition hover:text-ink"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
