import { describe, expect, it } from 'vitest'
import { getPullOffset, getPullProgress, REFRESH_AT } from '../src/lib/pullToRefresh'

describe('pull to refresh', () => {
  it('stays put without a downward pull', () => {
    expect(getPullOffset(0)).toBe(0)
    expect(getPullOffset(-40)).toBe(0)
  })

  it('always moves down with the finger, a little less each time', () => {
    const steps = [0, 50, 100, 150, 200, 300].map(getPullOffset)
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeGreaterThan(steps[i - 1])
    expect(steps[1] - steps[0]).toBeGreaterThan(steps[2] - steps[1])
    expect(getPullOffset(5000)).toBeLessThanOrEqual(130)
  })

  it('refreshes after a comfortable pull, not a small slip', () => {
    expect(getPullOffset(60)).toBeLessThan(REFRESH_AT)
    expect(getPullOffset(130)).toBeGreaterThanOrEqual(REFRESH_AT)
  })

  it('fills the ring exactly when letting go would refresh', () => {
    expect(getPullProgress(0)).toBe(0)
    expect(getPullProgress(REFRESH_AT - 1)).toBeLessThan(1)
    expect(getPullProgress(REFRESH_AT)).toBe(1)
    expect(getPullProgress(120)).toBe(1)
  })
})
