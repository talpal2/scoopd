import { leaveSmoothly } from '../lib/leaveSmoothly'

/** Asks once per device to turn on phone notifications. The phone's own question follows the tap. */
export default function NotificationPrompt({ phoneNotifications }) {
  const { busy, error, turnOn, stopAsking } = phoneNotifications

  return (
    <div ref={leaveSmoothly} className="sheet-backdrop fixed inset-0 z-[1300] flex items-end justify-center bg-black/55 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="notification-prompt-title"
        className="w-full max-w-lg rounded-t-3xl bg-white px-6 pt-7 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center shadow-xl sm:max-w-sm sm:rounded-3xl"
      >
        <img src="/logo.svg" alt="" className="mx-auto mb-3 h-20 w-20 rounded-full object-cover" />
        <h2 id="notification-prompt-title" className="text-xl font-bold text-ink">
          Get the scoop right away
        </h2>
        <p className="mt-1.5 text-[15px] text-muted">
          We can let you know when friends comment, tag you, follow you or give you a Scoop!, even
          when the app is closed.
        </p>
        {error && (
          <p role="alert" className="notice-error mt-4">
            {error}
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={turnOn}
          className="btn-primary mt-5 h-12 w-full text-base"
        >
          {busy ? 'Turning on...' : 'Turn on notifications'}
        </button>
        <button
          type="button"
          onClick={stopAsking}
          className="mt-1 w-full py-3 text-sm font-semibold text-muted hover:text-ink"
        >
          Not now
        </button>
        <p className="text-[13px] text-muted">
          You can change this any time in your profile settings.
        </p>
      </div>
    </div>
  )
}
