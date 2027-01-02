import { useEffect, useRef, useState } from 'react'
import HomeScreenGuide from './HomeScreenGuide'
import { isOnHomeScreen } from '../lib/homeScreen'
import { leaveSmoothly } from '../lib/leaveSmoothly'

// Each stop points at the element with the matching data-tour attribute.
// App.jsx opens the right screen for a stop, using `screen`. A stop without a
// target sits in the middle of the screen and shows its `Content`.
export const TOUR_STOPS = [
  {
    target: 'edit-profile',
    screen: 'profile',
    title: "Who's Scoop'n?",
    body: "Add an optional name and picture so friends know who's behind the cone.",
  },
  {
    target: 'find-near-me',
    screen: 'log',
    title: 'Log a Scoop',
    body: 'Tap the + any time. Search around you to find the shop, then log the flavor and your rating!',
  },
  {
    // Points at the tab without opening it, because opening Shops asks for location
    target: 'nearby-tab',
    screen: 'feed',
    title: 'Follow your cravings',
    body: 'Shops maps the ice cream close to you and finds any shop by name. It asks for your location when you open it. Say no and you can type a city instead.',
  },
  {
    target: 'past-scoops-tab',
    screen: 'profile',
    title: 'Scoops that never melt',
    body: 'Every scoop you log is kept here. Search them, sort them, or savor them again.',
  },
  {
    target: 'want-to-scoop-tab',
    screen: 'profile',
    title: 'Save room for more',
    body: "Want to try a friend's scoop or a new shop? Tap its bookmark to save it here for later.",
  },
  {
    target: 'friends',
    screen: 'feed',
    title: 'Ice cream is better with friends',
    body: 'Find fellow scoopers here. Their scoops show up in your Feed.',
  },
  {
    target: 'settings',
    screen: 'profile',
    title: 'Hit a rocky road?',
    body: 'Tap the gear on your profile, then "Report a bug or idea". Suggestions are always welcome!',
  },
  // Left out for anyone who already opened Scoop'd from their Home Screen
  ...(isOnHomeScreen()
    ? []
    : [
        {
          screen: 'feed',
          title: "Keep Scoop'd! one lick away",
          body: 'Add it to your Home Screen and it opens like any other app.',
          Content: HomeScreenGuide,
        },
      ]),
]

const HOLE_PADDING = 6
const BUBBLE_GAP = 16
const SCREEN_MARGIN = 20
const BUBBLE_MAX_WIDTH = 384

/** Follows an element's place on screen, including while its screen is still loading. */
function useTargetBox(target) {
  const [box, setBox] = useState(null)

  useEffect(() => {
    let frame = 0
    let last = ''

    function measure() {
      const rect = document.querySelector(`[data-tour="${target}"]`)?.getBoundingClientRect()
      const next = rect?.width
        ? {
            target,
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            screenWidth: window.innerWidth,
            screenHeight: window.innerHeight,
          }
        : null
      const signature = JSON.stringify(next)
      if (signature !== last) {
        last = signature
        setBox(next)
      }
      frame = window.requestAnimationFrame(measure)
    }

    measure()
    return () => window.cancelAnimationFrame(frame)
  }, [target])

  return box?.target === target ? box : null
}

/** Keeps the keyboard on the tour's own buttons, and lets Escape skip. */
function useTourKeys(onSkip) {
  const dialogRef = useRef(null)

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        onSkip()
        return
      }
      if (e.key !== 'Tab') return
      const buttons = Array.from(dialogRef.current?.querySelectorAll('button') || [])
      if (buttons.length === 0) return
      e.preventDefault()
      const step = e.shiftKey ? -1 : 1
      const current = buttons.indexOf(document.activeElement)
      buttons[(current + step + buttons.length) % buttons.length].focus()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onSkip])

  return dialogRef
}

export function WalkthroughWelcome({ name, onStart, onSkip }) {
  const dialogRef = useTourKeys(onSkip)

  return (
    <div ref={leaveSmoothly} className="dialog-backdrop card-space fixed inset-0 z-[1400] bg-black/55 flex items-center justify-center">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="walkthrough-welcome-title"
        className="bg-white w-full max-w-sm rounded-3xl shadow-xl px-6 pt-7 pb-5 text-center"
      >
        <img
          src="/logo.svg"
          alt=""
          className="w-20 h-20 mx-auto mb-3 rounded-full object-cover"
        />
        <h2
          id="walkthrough-welcome-title"
          className="text-xl font-bold text-ink break-words"
        >
          {name ? `Hi ${name}, welcome to Scoop'd! 🍦` : "Welcome to Scoop'd! 🍦"}
        </h2>
        <p className="text-[15px] text-muted mt-1.5">
          Want a quick taste of the app? It takes under a minute, and you don&apos;t have to
          fill anything in.
        </p>
        <button
          type="button"
          autoFocus
          onClick={onStart}
          className="mt-5 w-full py-3 rounded-full bg-pink-600 hover:bg-pink-700 text-white text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-300"
        >
          Give me a taste
        </button>
        <button
          type="button"
          onClick={onSkip}
          className="mt-1 w-full py-3 text-sm font-semibold text-muted hover:text-ink"
        >
          Skip for now
        </button>
      </div>
    </div>
  )
}

export default function WalkthroughTour({ stopIndex, onNext, onSkip }) {
  const stop = TOUR_STOPS[stopIndex]
  const isLast = stopIndex === TOUR_STOPS.length - 1
  const box = useTargetBox(stop.target)
  const dialogRef = useTourKeys(onSkip)
  const nextButtonRef = useRef(null)

  useEffect(() => {
    nextButtonRef.current?.focus({ preventScroll: true })
  }, [stopIndex])

  let bubbleStyle = {
    left: SCREEN_MARGIN,
    right: SCREEN_MARGIN,
    maxWidth: BUBBLE_MAX_WIDTH,
    ...(stop.target
      ? { bottom: 100, margin: '0 auto' }
      : { top: 0, bottom: 0, height: 'fit-content', maxHeight: '90%', margin: 'auto' }),
  }
  let arrowStyle = null

  if (box) {
    const holeTop = box.y - HOLE_PADDING
    const holeBottom = box.y + box.height + HOLE_PADDING
    const isBelow = box.y + box.height / 2 < box.screenHeight / 2
    const width = Math.min(BUBBLE_MAX_WIDTH, box.screenWidth - SCREEN_MARGIN * 2)
    const middle = box.x + box.width / 2

    bubbleStyle = {
      width,
      left: Math.min(
        Math.max(SCREEN_MARGIN, middle - width / 2),
        box.screenWidth - width - SCREEN_MARGIN
      ),
      ...(isBelow
        ? { top: holeBottom + BUBBLE_GAP }
        : { bottom: box.screenHeight - holeTop + BUBBLE_GAP }),
    }
    arrowStyle = {
      left: middle - 8,
      top: isBelow ? holeBottom + BUBBLE_GAP - 7 : holeTop - BUBBLE_GAP - 9,
    }
  }

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="walkthrough-stop-title"
      aria-describedby="walkthrough-stop-body"
      className={`fixed inset-0 z-[1400] touch-none ${box ? '' : 'bg-black/55'}`}
    >
      {box && (
        <>
          <div
            className="fixed rounded-2xl pointer-events-none"
            style={{
              left: box.x - HOLE_PADDING,
              top: box.y - HOLE_PADDING,
              width: box.width + HOLE_PADDING * 2,
              height: box.height + HOLE_PADDING * 2,
              boxShadow: '0 0 0 3px #e60076, 0 0 0 200vmax rgb(0 0 0 / 0.55)',
            }}
          />
          <div className="fixed w-4 h-4 bg-white rotate-45 rounded-[3px]" style={arrowStyle} />
        </>
      )}

      <div className="fixed touch-pan-y overflow-y-auto bg-white rounded-[20px] shadow-xl px-4 pt-3.5 pb-3" style={bubbleStyle}>
        <p className="text-[13px] text-muted">
          {stopIndex + 1} of {TOUR_STOPS.length}
        </p>
        <h2 id="walkthrough-stop-title" className="text-[17px] font-bold text-ink">
          {stop.title}
        </h2>
        <p id="walkthrough-stop-body" className="text-[15px] text-ink mt-0.5 leading-snug">
          {stop.body}
        </p>
        {stop.Content && <stop.Content />}
        <div className="mt-3 flex items-center justify-between">
          {isLast ? (
            <span />
          ) : (
            <button
              type="button"
              onClick={onSkip}
              className="py-2 pr-3 text-sm font-semibold text-muted hover:text-ink"
            >
              Skip tour
            </button>
          )}
          <button
            ref={nextButtonRef}
            type="button"
            onClick={onNext}
            className="px-5 py-2 rounded-full bg-pink-600 hover:bg-pink-700 text-white text-sm font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink-300"
          >
            {isLast ? 'Done' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  )
}
