import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getSavePhotoWay,
  isFromIPhoneCamera,
  needsCameraButton,
  savePhotoToPhone,
} from '../src/lib/savePhoto'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X)'
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) Chrome/148.0.0.0 Mobile'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'

const photo = (name = 'image.jpg') =>
  new File(['ice cream'], name, {
    type: 'image/jpeg',
    lastModified: new Date(2027, 0, 1, 20).getTime(),
  })

function useDevice(userAgent, more = {}) {
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints: 0, ...more })
}

afterEach(() => vi.unstubAllGlobals())

describe('saving a photo taken in the app', () => {
  it("opens an iPhone's share menu with the photo and nothing else, so Save Image is there", async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    useDevice(IPHONE, { share, canShare: () => true })
    expect(await savePhotoToPhone(photo())).toBe('done')
    const shared = share.mock.calls[0][0]
    expect(Object.keys(shared)).toEqual(['files'])
    expect(shared.files[0].name).toBe('scoopd-2027-01-01.jpg')
    expect(shared.files[0].size).toBe(photo().size)
  })

  it.each([
    ['AbortError', 'canceled'],
    ['NotAllowedError', 'failed'],
  ])('tells %s apart', async (name, answer) => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error(name), { name }))
    useDevice(IPHONE, { share, canShare: () => true })
    expect(await savePhotoToPhone(photo())).toBe(answer)
  })

  it('offers only what the device can do', () => {
    useDevice(IPHONE)
    expect(getSavePhotoWay(photo())).toBe(null)
    useDevice(ANDROID)
    expect(getSavePhotoWay(photo())).toBe('download')
    useDevice(MAC)
    expect(getSavePhotoWay(photo())).toBe(null)
  })

  it.each([
    [IPHONE, false],
    [MAC, false],
    [ANDROID, true],
  ])('has a separate camera button only on Android (%s)', (userAgent, answer) => {
    useDevice(userAgent)
    expect(needsCameraButton()).toBe(answer)
  })

  it("knows an iPhone's new photo from one in the library", () => {
    useDevice(IPHONE)
    expect(isFromIPhoneCamera(photo())).toBe(true)
    expect(isFromIPhoneCamera(photo('IMG_1234.jpeg'))).toBe(false)
    useDevice(ANDROID)
    expect(isFromIPhoneCamera(photo())).toBe(false)
  })
})
