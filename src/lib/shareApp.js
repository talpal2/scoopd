// Always the live site, so a copy of the app being tried out never shares its own address.
// If the site's address changes, change it here and in `index.html`.
export const APP_LINK = 'https://scoopd-mu.vercel.app/'

// The link goes last, where phones turn it into a preview
export const APP_INVITE = `Rate every cone, cup, and pint with Scoop'd! 🍦 ${APP_LINK}`

/**
 * Opens the device's own share menu, or copies the invite where there isn't one.
 * The link is part of the text on purpose: given separately, some apps, such as
 * Messages, can keep the link and drop the words.
 * Call it straight from a tap, because browsers refuse to share otherwise.
 * Answers 'shared', 'canceled', 'copied' or 'failed'.
 */
export async function shareApp() {
  if (navigator.share) {
    try {
      await navigator.share({ text: APP_INVITE })
      return 'shared'
    } catch (error) {
      if (error?.name === 'AbortError') return 'canceled'
    }
  }
  try {
    await navigator.clipboard.writeText(APP_INVITE)
    return 'copied'
  } catch {
    return 'failed'
  }
}
