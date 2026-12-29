import { afterEach, describe, expect, it, vi } from 'vitest'
import { APP_INVITE, shareApp } from '../src/lib/shareApp'

const failWith = (name) => vi.fn().mockRejectedValue(Object.assign(new Error(name), { name }))
const works = () => vi.fn().mockResolvedValue(undefined)

function useDevice({ share, writeText }) {
  vi.stubGlobal('navigator', { share, clipboard: writeText && { writeText } })
}

afterEach(() => vi.unstubAllGlobals())

describe("sharing Scoop'd", () => {
  it("opens the phone's share menu with the message and the live link as one text", async () => {
    const device = { share: works(), writeText: works() }
    useDevice(device)
    expect(await shareApp()).toBe('shared')
    expect(device.share).toHaveBeenCalledWith({
      text: "Rate every cone, cup, and pint with Scoop'd! 🍦 https://scoopd-mu.vercel.app/",
    })
    expect(device.writeText).not.toHaveBeenCalled()
  })

  it('does nothing more when the share menu is closed without sharing', async () => {
    const device = { share: failWith('AbortError'), writeText: works() }
    useDevice(device)
    expect(await shareApp()).toBe('canceled')
    expect(device.writeText).not.toHaveBeenCalled()
  })

  it.each([
    ['there is no share menu', undefined],
    ['the share menu does not open', failWith('NotAllowedError')],
  ])('copies the same invite when %s', async (_, share) => {
    const device = { share, writeText: works() }
    useDevice(device)
    expect(await shareApp()).toBe('copied')
    expect(device.writeText).toHaveBeenCalledWith(APP_INVITE)
  })

  it('says so when the invite could not be copied either', async () => {
    useDevice({ writeText: failWith('NotAllowedError') })
    expect(await shareApp()).toBe('failed')
    useDevice({})
    expect(await shareApp()).toBe('failed')
  })
})
