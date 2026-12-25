import { afterEach, expect, it, vi } from 'vitest'
import { getHomeScreenGuideId } from '../src/lib/homeScreen'

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['Safari on iPhone', 'iphone-safari', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) Version/18.5 Mobile/15E148 Safari/604.1' }],
  ['Chrome on iPhone', 'iphone-chrome', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1' }],
  ['an iPad that says it is a Mac', 'iphone-safari', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }],
  ['Android', 'android-chrome', { userAgent: 'Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 Mobile Safari/537.36' }],
  ['a Mac', null, { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 }],
])('picks the Home Screen directions for %s', (_, guideId, device) => {
  vi.stubGlobal('navigator', device)
  expect(getHomeScreenGuideId()).toBe(guideId)
})
