import { useEffect, useMemo, useState } from 'react'
import { findCloserBranch, isChain } from './chainBranches'
import { getCoordsWithoutAsking, getCurrentCoords } from './myLocation'

/**
 * Checks whether the picked shop is the branch the person is at. Only uses their
 * location if the phone already shares it; otherwise `canAsk` is true for shops
 * with several branches, and `checkNow` asks. Pass no maker to skip the check.
 */
export function useBranchCheck({ maker, makers }) {
  // { makerId, status: 'unknown' | 'ok' | 'closer' | 'error', closer, asked }
  const [result, setResult] = useState(null)
  const [keptMakerId, setKeptMakerId] = useState(null)
  const [checking, setChecking] = useState(false)
  const makerId = maker?.id || null

  async function check(getCoords, signal, asked) {
    let next = { status: 'unknown' }
    try {
      const here = await getCoords()
      if (here && !signal?.aborted) {
        const closer = await findCloserBranch({ maker, makers, here, signal })
        next = { status: closer ? 'closer' : 'ok', closer }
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
  const chain = useMemo(
    () => Boolean(maker && maker.address && isChain(maker, makers)),
    [maker, makers]
  )

  return {
    closer:
      current?.status === 'closer' && keptMakerId !== makerId
        ? current.closer
        : null,
    canAsk: chain && current?.status === 'unknown',
    message:
      current?.status === 'error'
        ? current.message
        : current?.status === 'ok' && current.asked
          ? 'You’re all set. We don’t know of a closer one.'
          : '',
    checking,
    checkNow,
    keepPicked: () => setKeptMakerId(makerId),
  }
}
