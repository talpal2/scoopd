import { Check } from 'lucide-react'
import { getMapApps, rememberMapApp, useMapAppId } from '../lib/shopMaps'
import CardDialog from './CardDialog'

/** Changes the map app that Directions and See on Maps open, from the settings gear. */
export default function MapAppSettings({ onClose }) {
  const savedId = useMapAppId()

  return (
    <CardDialog
      title="Map app"
      subtitle={
        <p className="mt-0.5 text-[13px] text-muted">
          Directions and See on Maps open in this app, on this device.
        </p>
      }
      onClose={onClose}
    >
      <ul className="divide-y divide-line">
        {getMapApps('directions').map((app) => {
          const picked = app.id === savedId
          return (
            <li key={app.id}>
              <button
                type="button"
                aria-pressed={picked}
                onClick={() => {
                  rememberMapApp(app)
                  onClose()
                }}
                className="flex w-full items-center gap-3 py-3 text-left text-[15px] text-ink"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{app.name}</span>
                  {!app.page && (
                    <span className="block text-[13px] text-muted">
                      Directions only. See on Maps opens Google Maps.
                    </span>
                  )}
                </span>
                {picked && <Check className="h-5 w-5 shrink-0 text-pink-600" />}
              </button>
            </li>
          )
        })}
      </ul>
    </CardDialog>
  )
}
