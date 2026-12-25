export function isAppleTouchDevice() {
  // iPads say they are Macs, but Macs have no touch screen
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

/** Whether Scoop'd was opened from its own icon, rather than in a browser tab. */
export function isOnHomeScreen() {
  return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches
}

/** Which of HomeScreenGuide's directions fit this device, or null on a computer. */
export function getHomeScreenGuideId() {
  if (isAppleTouchDevice()) {
    // Chrome on iPhone calls itself CriOS
    return /CriOS/.test(navigator.userAgent) ? 'iphone-chrome' : 'iphone-safari'
  }
  return /Android/.test(navigator.userAgent) ? 'android-chrome' : null
}
