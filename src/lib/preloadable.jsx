import { lazy, useState } from 'react'

/**
 * A screen that downloads separately, like React's `lazy`, but that can be
 * fetched early with `Screen.preload()`. Once it has arrived it opens straight
 * away, where `lazy` alone would still flash its loading message the first time.
 */
export function preloadable(load) {
  let loaded = null
  const preload = async () => {
    const module = await load()
    loaded = module.default
    return module
  }
  const LazyScreen = lazy(preload)

  function Screen(props) {
    // Chosen once, so the screen isn't restarted if it arrives while showing
    const [Component] = useState(() => loaded || LazyScreen)
    return <Component {...props} />
  }
  Screen.preload = preload
  return Screen
}
