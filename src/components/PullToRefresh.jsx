import { useEffect, useRef } from 'react'
import { getPullOffset, getPullProgress, REFRESH_AT } from '../lib/pullToRefresh'

const RING_LENGTH = 2 * Math.PI * 9
const SLIDE = 'height 280ms cubic-bezier(0.2, 0.8, 0.2, 1)'
// Long enough to see that something happened, even when the answer comes at once
const SHORTEST_SPIN_MS = 600
// Before this, a finger could still be tapping or swiping sideways
const DECIDE_AFTER = 4

// Pop-ups, menus and the bottom bar are all fixed, and the map moves by itself
const NOT_FROM = '[role="dialog"], .fixed, .leaflet-container'

function canStartFrom(target) {
  if (!(target instanceof Element) || target.closest(NOT_FROM)) return false
  for (let el = target; el && el !== document.documentElement; el = el.parentElement) {
    if (el !== document.body && el.scrollTop > 0) return false
  }
  return true
}

/**
 * Pull down from the top of any tab to refresh. The page follows the finger, a ring
 * fills in the space above it, and letting go of a full ring runs `onRefresh`.
 *
 * It draws straight to the page instead of through React state, because redrawing the
 * whole app on every finger movement is what makes a pull stutter. The page moves by
 * growing this space, never with a transform, which would shift the pop-ups inside it.
 */
export default function PullToRefresh({ onRefresh }) {
  const spaceRef = useRef(null)
  const spinnerRef = useRef(null)
  const ringRef = useRef(null)
  const statusRef = useRef(null)
  const onRefreshRef = useRef(onRefresh)

  useEffect(() => {
    onRefreshRef.current = onRefresh
  }, [onRefresh])

  useEffect(() => {
    const space = spaceRef.current
    const spinner = spinnerRef.current
    const ring = ringRef.current
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

    let start = null // where the finger went down, while it could still be a pull
    let pulling = false
    let refreshing = false
    let offset = 0
    let frame = 0
    let gone = false

    const draw = () => {
      frame = 0
      const progress = getPullProgress(offset)
      space.style.height = `${offset}px`
      // Grows with the space, so it is never cut off
      spinner.style.opacity = progress
      spinner.style.transform = `scale(${progress}) rotate(${progress * 270 - 90}deg)`
      ring.style.strokeDashoffset = RING_LENGTH * (1 - 0.8 * progress)
    }

    const slideTo = (height) => {
      cancelAnimationFrame(frame)
      const slide = reduceMotion.matches ? '' : SLIDE
      space.style.transition = slide
      spinner.style.transition = slide && 'opacity 200ms ease-out, transform 280ms ease-out'
      offset = height
      draw()
    }

    const refresh = async () => {
      refreshing = true
      slideTo(REFRESH_AT)
      ring.classList.add('pull-spin')
      statusRef.current.textContent = 'Refreshing'
      try {
        await Promise.allSettled([
          onRefreshRef.current(),
          new Promise((resolve) => window.setTimeout(resolve, SHORTEST_SPIN_MS)),
        ])
      } finally {
        refreshing = false
        if (!gone) {
          statusRef.current.textContent = ''
          slideTo(0)
          ring.classList.remove('pull-spin')
        }
      }
    }

    const handleStart = (e) => {
      if (pulling) {
        // A second finger ends the pull without refreshing
        pulling = false
        slideTo(0)
      }
      start =
        !refreshing && e.touches.length === 1 && window.scrollY <= 0 && canStartFrom(e.target)
          ? { x: e.touches[0].clientX, y: e.touches[0].clientY }
          : null
    }

    const handleMove = (e) => {
      if (!start) return
      const down = e.touches[0].clientY - start.y
      const across = Math.abs(e.touches[0].clientX - start.x)

      if (!pulling) {
        if (Math.max(Math.abs(down), across) < DECIDE_AFTER) {
          // Phones decide here whether to scroll by themselves
          if (down > across && e.cancelable) e.preventDefault()
          return
        }
        if (down <= across || !e.cancelable || window.scrollY > 0) {
          start = null
          return
        }
        pulling = true
        space.style.transition = ''
        spinner.style.transition = ''
      }

      // Keeps the phone's own bounce and refresh from moving the page as well
      if (e.cancelable) e.preventDefault()
      offset = getPullOffset(down - DECIDE_AFTER)
      if (!frame) frame = requestAnimationFrame(draw)
    }

    const handleEnd = (e) => {
      start = null
      if (!pulling) return
      pulling = false
      if (e.type === 'touchend' && offset >= REFRESH_AT) void refresh()
      else slideTo(0)
    }

    // `passive: false` lets handleMove hold the page still
    document.addEventListener('touchstart', handleStart, { passive: true })
    document.addEventListener('touchmove', handleMove, { passive: false })
    document.addEventListener('touchend', handleEnd)
    document.addEventListener('touchcancel', handleEnd)
    return () => {
      gone = true
      cancelAnimationFrame(frame)
      document.removeEventListener('touchstart', handleStart)
      document.removeEventListener('touchmove', handleMove)
      document.removeEventListener('touchend', handleEnd)
      document.removeEventListener('touchcancel', handleEnd)
    }
  }, [])

  return (
    <>
      <p ref={statusRef} role="status" className="sr-only" />
      <div ref={spaceRef} aria-hidden="true" className="flex h-0 items-center justify-center">
        <div ref={spinnerRef} className="h-7 w-7 shrink-0 opacity-0">
          <svg ref={ringRef} viewBox="0 0 24 24" className="h-full w-full">
            <circle
              cx="12"
              cy="12"
              r="9"
              fill="none"
              stroke="var(--color-pink-600)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={RING_LENGTH}
            />
          </svg>
        </div>
      </div>
    </>
  )
}
