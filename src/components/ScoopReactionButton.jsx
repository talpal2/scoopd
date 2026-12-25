import { useEffect, useRef, useState } from 'react'
import ScooperIcon from './ScooperIcon'

const LONG_PRESS_MS = 450

/**
 * The Scoop! button. A tap gives or takes back a Scoop!, and the number (or a long press)
 * shows who gave one.
 */
export default function ScoopReactionButton({
  count,
  hasScooped,
  disabled = false,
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
        hasScooped ? 'bg-pink-600 text-white' : 'bg-pink-100 text-pink-800'
      } ${bouncing ? 'scoop-bounce' : ''}`}
    >
      <button
        type="button"
        aria-pressed={hasScooped}
        disabled={disabled}
        onClick={(e) =>
          handleTap(e, () => {
            setBouncing(!hasScooped)
            onToggle()
          })
        }
        className={`flex items-center gap-1 pl-2.5 transition ${count > 0 ? 'pr-1.5' : 'pr-3'} ${
          hasScooped ? 'hover:bg-pink-700' : 'hover:bg-pink-200'
        }`}
      >
        <ScooperIcon className="w-5 h-5" bowl={hasScooped ? '#FF9CC6' : '#FFFFFF'} />
        Scoop!
      </button>
      {count > 0 && (
        <button
          type="button"
          aria-label={`${count} ${count === 1 ? 'person' : 'people'} gave a Scoop! See who`}
          title="See who clicked Scoop!"
          onClick={(e) => handleTap(e, onShowPeople)}
          className={`pl-1.5 pr-3 tabular-nums transition ${
            hasScooped ? 'hover:bg-pink-700' : 'hover:bg-pink-200'
          }`}
        >
          {count}
        </button>
      )}
    </div>
  )
}
