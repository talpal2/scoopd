import { useState } from 'react'
import { MapPin, Navigation } from 'lucide-react'
import { getMapAppFor, getMapApps, useMapAppId } from '../lib/shopMaps'
import MapAppPicker from './MapAppPicker'

const LINKS = [
  { kind: 'directions', label: 'Directions', Icon: Navigation },
  { kind: 'page', label: 'See on Maps', Icon: MapPin },
]

/** Directions to a shop, and its page in the person's map app. The shop needs a spot. */
export default function ShopMapLinks({ shop }) {
  const savedId = useMapAppId()
  const savedApp = getMapApps('directions').find((app) => app.id === savedId)
  // What to open once an app is picked, while asking which one to use
  const [pickingFor, setPickingFor] = useState(null)

  return (
    // In a list, a tap here shouldn't also tap the row
    <div onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap gap-2">
        {LINKS.map(({ kind, label, Icon }) => {
          const app = getMapAppFor(kind, savedId)
          const content = (
            <>
              <Icon className="h-4 w-4" />
              {label}
            </>
          )
          return app ? (
            <a
              key={kind}
              href={app[kind](shop)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-soft px-4"
            >
              {content}
            </a>
          ) : (
            <button
              key={kind}
              type="button"
              onClick={() => setPickingFor(kind)}
              className="btn-soft px-4"
            >
              {content}
            </button>
          )
        })}
      </div>
      {savedApp && (
        <button
          type="button"
          onClick={() => setPickingFor('directions')}
          className="pt-2 pb-1 text-[13px] text-muted hover:text-ink"
        >
          Opens {savedApp.name} · <span className="underline underline-offset-2">Change</span>
        </button>
      )}
      {pickingFor && (
        <MapAppPicker shop={shop} kind={pickingFor} onClose={() => setPickingFor(null)} />
      )}
    </div>
  )
}
