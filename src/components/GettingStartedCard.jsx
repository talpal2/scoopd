import { Check, ChevronRight, X } from 'lucide-react'

/** New members' optional to-do list on the Feed. Each item is `{ label, hint, done, onOpen }`. */
export default function GettingStartedCard({ items, onClose }) {
  const doneCount = items.filter((item) => item.done).length
  const allDone = doneCount === items.length

  return (
    <section className="bg-white rounded-2xl border border-pink-100 px-4 pt-4 pb-2 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-gray-900">
            {allDone ? "You're all set! 🥳" : 'Your first few licks 🍦'}
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            {allDone
              ? 'Tap the X to put this list away. Happy scooping!'
              : `${doneCount} of ${items.length} scooped. Do these any time, or not at all.`}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close getting started list"
          onClick={onClose}
          className="p-1.5 -mt-1 -mr-1.5 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="mt-2.5 mb-1.5 h-1.5 rounded-full bg-pink-100 overflow-hidden">
        <div
          className="h-full rounded-full bg-pink-500 transition-all"
          style={{ width: `${(doneCount / items.length) * 100}%` }}
        />
      </div>

      <ul className="divide-y divide-pink-50">
        {items.map((item) => (
          <li key={item.label}>
            <button
              type="button"
              disabled={item.done}
              onClick={item.onOpen}
              className="w-full py-2.5 flex items-center gap-3 text-left"
            >
              <span
                className={`w-5.5 h-5.5 shrink-0 rounded-full border-2 flex items-center justify-center ${
                  item.done ? 'bg-pink-500 border-pink-500 text-white' : 'border-pink-300'
                }`}
              >
                {item.done && <Check className="w-3 h-3" strokeWidth={3} />}
              </span>
              <span className="flex-1 min-w-0">
                <span
                  className={`block text-sm font-semibold ${
                    item.done ? 'text-gray-400 line-through' : 'text-gray-800'
                  }`}
                >
                  {item.label}
                  {item.done && <span className="sr-only"> (done)</span>}
                </span>
                <span className="block text-xs text-gray-500">{item.hint}</span>
              </span>
              {!item.done && <ChevronRight className="w-4 h-4 shrink-0 text-pink-600" />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
