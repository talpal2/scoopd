// Always the live site, so a copy of the app being tried out never shares its own address.
// If the site's address changes, change it here and in `index.html`.
export const APP_LINK = 'https://scoopd-mu.vercel.app/'

export const APP_INVITE = {
  title: "Scoop'd!",
  text: "Join me on Scoop'd! 🍦 Log, rate and discover ice cream with friends.",
  url: APP_LINK,
}

/**
 * Opens the device's own share menu, or copies the link where there isn't one.
 * Call it straight from a tap, because browsers refuse to share otherwise.
 * Answers 'shared', 'canceled', 'copied' or 'failed'.
 */
export async function shareApp() {
  if (navigator.share) {
    try {
      await navigator.share(APP_INVITE)
      return 'shared'
    } catch (error) {
      if (error?.name === 'AbortError') return 'canceled'
    }
  }
  try {
    await navigator.clipboard.writeText(APP_LINK)
    return 'copied'
  } catch {
    return 'failed'
  }
}
