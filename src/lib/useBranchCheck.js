import { useEffect, useState } from 'react'
import { findCloserBranch, getFarMeters } from './chainBranches'
import { getCoordsWithoutAsking, getCurrentCoords } from './myLocation'

/**
 * Checks whether the person is close to the picked shop, chain or not. Only uses
 * their location if the phone already shares it; otherwise `canAsk` is true and
 * `checkNow` asks. Pass no maker to skip the check.
 */
export function useBranchCheck({ maker, makers }) {
  // { makerId, status: 'unknown' | 'close' | 'far' | 'error', farMeters, closer,
  //   asked }
  const [result, setResult] = useState(null)
  const [keptMakerId, setKeptMakerId] = useState(null)
  const [checking, setChecking] = useState(false)
  // Without a spot on the map there's nothing to measure
  const makerId = maker?.lat != null && maker.lng != null ? maker.id : null

  async function check(getCoords, signal, asked) {
    let next = { status: 'unknown' }
    try {
      const here = await getCoords()
      if (here && !signal?.aborted) {
        const farMeters = getFarMeters(maker, here)
        // How far it is still matters if the map can't look for other branches
        const closer =
          farMeters &&
          (await findCloserBranch({
            maker,
            makers,
            here,
            pickedMeters: farMeters,
            signal,
          }).catch(() => null))
        next = { status: farMeters ? 'far' : 'close', farMeters, closer }
      }
    } catch (err) {
      // A check that fails on its own stays quiet; nobody asked for it
      if (asked) next = { status: 'error', message: err.message }
    }
    if (!signal?.aborted) setResult({ ...next, makerId, asked })
  }

  useEffect(() => {
    if (!makerId) return
    const controller = new AbortController()
    check(getCoordsWithoutAsking, controller.signal, false)
    return () => controller.abort()
    // Runs once per picked shop, not each time the list of shops refreshes
  }, [makerId])

  async function checkNow() {
    setChecking(true)
    await check(getCurrentCoords, undefined, true)
    setChecking(false)
  }

  // A result for the shop picked before this one no longer counts
  const current = makerId && result?.makerId === makerId ? result : null
  const showFar = current?.status === 'far' && keptMakerId !== makerId

  return {
    closer: showFar ? current.closer : null,
    farMeters: showFar ? current.farMeters : null,
    canAsk: current?.status === 'unknown',
    message:
      current?.status === 'error'
        ? current.message
        : current?.status === 'close' && current.asked
          ? 'You’re close by, so you’re all set.'
          : '',
    checking,
    checkNow,
    keepPicked: () => setKeptMakerId(makerId),
  }
}
