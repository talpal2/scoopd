import { useEffect, useRef, useState } from 'react'
import ScooperIcon from './ScooperIcon'

const LONG_PRESS_MS = 450

/**
 * The Scoop! button. A tap gives or takes back a Scoop!, and the number (or a long press)
 * shows who gave one. `small` is the one beside a comment: only the scooper and the number.
 */
export default function ScoopReactionButton({
  count,
  hasScooped,
  disabled = false,
  small = false,
  className = '',
  onToggle,
  onShowPeople,
}) {
  const pressTimerRef = useRef(null)
  const pressTriggeredRef = useRef(false)
  const [bouncing, setBouncing] = useState(false)

  function clearPressTimer() {
    clearTimeout(pressTimerRef.current)
  }

  useEffect(() => clearPressTimer, [])

  function handlePointerDown(e) {
    e.stopPropagation()
    pressTriggeredRef.current = false
    clearPressTimer()
    pressTimerRef.current = setTimeout(() => {
      pressTriggeredRef.current = true
      onShowPeople()
    }, LONG_PRESS_MS)
  }

  // The tap that ends a long press shouldn't also count as a tap
  function handleTap(e, action) {
    e.stopPropagation()
    if (pressTriggeredRef.current) {
      pressTriggeredRef.current = false
      return
    }
    action()
  }

  const hoverColor = small
    ? 'hover:bg-cream'
    : hasScooped ? 'hover:bg-pink-700' : 'hover:bg-pink-200'

  return (
    <div
      onPointerDown={handlePointerDown}
      onPointerUp={clearPressTimer}
      onPointerLeave={clearPressTimer}
      onPointerCancel={clearPressTimer}
      onContextMenu={(e) => {
        e.preventDefault()
        e.stopPropagation()
        clearPressTimer()
        onShowPeople()
      }}
      onAnimationEnd={() => setBouncing(false)}
      className={`press-together inline-flex h-8 shrink-0 items-stretch overflow-hidden rounded-full text-[13px] font-bold select-none transition ${
        small
          ? hasScooped ? 'text-berry' : 'text-muted'
          : hasScooped ? 'bg-pink-600 text-white' : 'bg-pink-100 text-pink-800'
      } ${bouncing ? 'scoop-bounce' : ''} ${className}`}
    >
      <button
        type="button"
        aria-pressed={hasScooped}
        aria-label={small ? 'Scoop! this comment' : undefined}
        disabled={disabled}
        onClick={(e) =>
          handleTap(e, () => {
            setBouncing(!hasScooped)
            onToggle()
          })
        }
        className={`flex items-center gap-1 transition ${
          small ? 'px-1.5' : `pl-2.5 ${count > 0 ? 'pr-1.5' : 'pr-3'}`
        } ${hoverColor}`}
      >
        <ScooperIcon className="w-5 h-5" bowl={hasScooped ? '#FF9CC6' : small ? 'none' : '#FFFFFF'} />
        {!small && 'Scoop!'}
      </button>
      {count > 0 && (
        <button
          type="button"
          aria-label={`${count} ${count === 1 ? 'person' : 'people'} gave a Scoop! See who`}
          title="See who clicked Scoop!"
          onClick={(e) => handleTap(e, onShowPeople)}
          className={`tabular-nums transition ${small ? 'pl-0.5 pr-2' : 'pl-1.5 pr-3'} ${hoverColor}`}
        >
          {count}
        </button>
      )}
    </div>
  )
}
