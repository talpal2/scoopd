import { useState } from 'react'
import { Ellipsis, EllipsisVertical, Share, SquarePlus } from 'lucide-react'
import { getHomeScreenGuideId } from '../lib/homeScreen'

/** A browser button's name, with its icon when it has one, as it looks on the phone. */
function Tap({ icon: Icon, children }) {
  return (
    <b className="font-semibold">
      {Icon && <Icon aria-hidden="true" className="mr-1 inline h-[18px] w-[18px] align-[-3px] text-pink-600" />}
      {children}
    </b>
  )
}

const IPHONE_LAST_STEPS = [
  <>
    Scroll down and tap <Tap icon={SquarePlus}>Add to Home Screen</Tap>.
  </>,
  <>
    Leave <Tap>Open as Web App</Tap> on if you see it, then tap <Tap>Add</Tap>.
  </>,
]
const IPHONE_NOTE = 'You may need to log in again the first time you open it there.'

// Browsers rename and move these buttons now and then, so check the wording when they update
const GUIDES = [
  {
    id: 'iphone-safari',
    phone: 'iPhone',
    browser: 'Safari',
    steps: [
      <>
        Tap <Tap icon={Ellipsis}>More</Tap> by the address bar, then{' '}
        <Tap icon={Share}>Share</Tap>. No More button? Just tap Share.
      </>,
      ...IPHONE_LAST_STEPS,
    ],
    note: IPHONE_NOTE,
  },
  {
    id: 'iphone-chrome',
    phone: 'iPhone',
    browser: 'Chrome',
    steps: [
      <>
        Tap <Tap icon={Share}>Share</Tap> at the right of the address bar.
      </>,
      ...IPHONE_LAST_STEPS,
    ],
    note: IPHONE_NOTE,
  },
  {
    id: 'android-chrome',
    phone: 'Android',
    browser: 'Chrome',
    steps: [
      <>
        Tap <Tap icon={EllipsisVertical}>More</Tap> by the address bar.
      </>,
      <>
        Tap <Tap>Install and create shortcut</Tap> or <Tap>Add to Home screen</Tap>.
      </>,
      <>
        Tap <Tap>Install</Tap>.
      </>,
    ],
  },
]

/** How to add Scoop'd to a phone's Home Screen. Opens on the directions for this device. */
export default function HomeScreenGuide() {
  const [deviceGuideId] = useState(getHomeScreenGuideId)
  const [guideId, setGuideId] = useState(deviceGuideId || GUIDES[0].id)
  const guide = GUIDES.find((option) => option.id === guideId)

  return (
    <div className="mt-3 text-ink">
      <div role="group" aria-label="Your phone and browser" className="grid grid-cols-3 gap-1.5">
        {GUIDES.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={option.id === guideId}
            onClick={() => setGuideId(option.id)}
            className={`rounded-2xl px-1 py-2 text-center leading-tight transition ${
              option.id === guideId ? 'bg-pink-600 text-white' : 'bg-cream text-ink'
            }`}
          >
            <span className="block text-sm font-bold">{option.phone}</span>
            <span className="block text-[13px]">{option.browser}</span>
          </button>
        ))}
      </div>

      {!deviceGuideId && (
        <p className="mt-3 text-[15px] leading-snug">
          On your phone, go to <b className="font-semibold break-words">{window.location.host}</b>,
          then:
        </p>
      )}
      <ol className="mt-3 space-y-2.5">
        {guide.steps.map((step, index) => (
          <li key={index} className="flex gap-2.5 text-[15px] leading-snug">
            <span
              aria-hidden="true"
              className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-pink-100 text-[13px] font-bold text-pink-700"
            >
              {index + 1}
            </span>
            <span className="min-w-0">{step}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[13px] leading-snug text-muted">
        {guide.note} Using another browser? Open Scoop&apos;d! in {guide.browser} first.
      </p>
    </div>
  )
}
